/**
 * Heat Pump Cycle Table Card for Home Assistant (HACS Frontend)
 * Displays a configurable N-day table of heat pump compressor starts
 * (total, heating, domestic hot water) and average outdoor temperature
 * using Home Assistant's built-in recorder long-term statistics.
 */

const CARD_VERSION = "1.1.0";
const REFRESH_INTERVAL_MS = 10 * 60 * 1000;

const KEY_TO_CONFIG_FIELD = {
  heating_starts_total: "heating_starts_entity",
  dhw_starts_total: "dhw_starts_entity",
  starts_total: "starts_total_entity",
  heating_starts_today: "heating_starts_today_entity",
  dhw_starts_today: "dhw_starts_today_entity",
  starts_today: "starts_today_entity",
  avg_cycle_duration_24h: "avg_duration_24h_entity",
  avg_cycle_duration_7d: "avg_duration_7d_entity",
  mode: "mode_entity",
};

const ENTITY_ID_FALLBACK_PATTERNS = [
  ["heating_starts_today_entity", /(heating_starts_today|heiz_starts_heute)$/i],
  ["dhw_starts_today_entity", /(dhw_starts_today|warmwasser_starts_heute|hot_water_starts_today)$/i],
  ["starts_today_entity", /(starts_today|starts_heute)$/i],
  ["heating_starts_entity", /(heating_starts_total|heiz_starts_gesamt)$/i],
  ["dhw_starts_entity", /(dhw_starts_total|warmwasser_starts_gesamt|hot_water_starts_total)$/i],
  ["starts_total_entity", /(starts_total|starts_gesamt)$/i],
  ["mode_entity", /(mode|betriebsmodus|operating_mode)$/i],
  ["avg_duration_24h_entity", /(avg_cycle_duration_24h|taktlaufzeit_24h|duration_24h)$/i],
  ["avg_duration_7d_entity", /(avg_cycle_duration_7d|taktlaufzeit_7_tage|taktlaufzeit_7d|duration_7d)$/i],
];

/**
 * Resolve all heatpump_cycle_counter entities belonging to a device_id.
 * Matches by translation_key or unique_id suffix first (language-independent),
 * then falls back to entity_id suffix patterns. Explicit config fields always win.
 */
export function resolveEntitiesFromRegistry(entries, deviceId, explicitConfig = {}) {
  const resolved = { ...explicitConfig };
  if (!deviceId || !entries) return resolved;

  const list = Array.isArray(entries) ? entries : Object.values(entries);
  const deviceEntries = list.filter(
    (e) => e && e.device_id === deviceId && typeof e.entity_id === "string" && e.entity_id.startsWith("sensor.")
  );

  for (const entry of deviceEntries) {
    let matchedField = null;

    // 1. Exact translation_key match
    if (entry.translation_key && KEY_TO_CONFIG_FIELD[entry.translation_key]) {
      matchedField = KEY_TO_CONFIG_FIELD[entry.translation_key];
    }

    // 2. unique_id suffix match (e.g. "<entry_id>_starts_total")
    if (!matchedField && typeof entry.unique_id === "string") {
      for (const [key, field] of Object.entries(KEY_TO_CONFIG_FIELD)) {
        if (entry.unique_id.endsWith(`_${key}`)) {
          matchedField = field;
          break;
        }
      }
    }

    // 3. Fallback entity_id suffix match (for non-admin hass.entities fallback)
    if (!matchedField) {
      for (const [field, pattern] of ENTITY_ID_FALLBACK_PATTERNS) {
        if (pattern.test(entry.entity_id)) {
          matchedField = field;
          break;
        }
      }
    }

    if (matchedField && !resolved[matchedField]) {
      resolved[matchedField] = entry.entity_id;
    }
  }

  return resolved;
}

/**
 * Parse HA recorder timestamp (ms epoch, s epoch, or ISO string) into a local Date.
 */
export function parseStatTimestamp(raw) {
  if (typeof raw === "number") {
    return new Date(raw > 1e12 ? raw : raw * 1000);
  }
  return new Date(raw);
}

/**
 * Format a Date as local YYYY-MM-DD key.
 */
export function toLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Format a YYYY-MM-DD key into DD.MM.YYYY (or locale-formatted date).
 */
export function formatDateLabel(dateKey, locale = "de-DE") {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function toFiniteNumber(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/**
 * Build ordered daily table rows, totals, and averages from HA recorder statistics
 * plus optional live "today" entity values.
 */
export function buildDailyRows({
  stats = {},
  config = {},
  liveToday = {},
  now = new Date(),
}) {
  const days = Math.max(1, Math.min(31, Number(config.days ?? 7)));
  const todayKey = toLocalDateKey(now);

  // Build ordered list of date keys: [today - days, ..., today]
  const dateKeys = [];
  for (let offset = days; offset >= 0; offset -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    dateKeys.push(toLocalDateKey(d));
  }

  // Index recorder statistics by entity_id -> dateKey -> stat entry
  const indexed = {};
  for (const [entityId, entries] of Object.entries(stats || {})) {
    const map = new Map();
    if (Array.isArray(entries)) {
      for (const entry of entries) {
        const dt = parseStatTimestamp(entry.start);
        if (!Number.isNaN(dt.getTime())) {
          map.set(toLocalDateKey(dt), entry);
        }
      }
    }
    indexed[entityId] = map;
  }

  const getChange = (entityId, dateKey) => {
    if (!entityId || !indexed[entityId]) return null;
    const entry = indexed[entityId].get(dateKey);
    if (!entry) return null;
    const v = toFiniteNumber(entry.change);
    return v === null ? null : Math.max(0, Math.round(v));
  };

  const getMean = (entityId, dateKey) => {
    if (!entityId || !indexed[entityId]) return null;
    const entry = indexed[entityId].get(dateKey);
    if (!entry) return null;
    return toFiniteNumber(entry.mean);
  };

  const rows = dateKeys.map((dateKey) => {
    const isToday = dateKey === todayKey;

    let starts = getChange(config.starts_total_entity, dateKey);
    let heating = getChange(config.heating_starts_entity, dateKey);
    let dhw = getChange(config.dhw_starts_entity, dateKey);
    const outdoorTemp = getMean(config.outdoor_temp_entity, dateKey);

    // Override today's row with live states when available
    if (isToday) {
      const liveStarts = toFiniteNumber(liveToday.starts);
      const liveHeating = toFiniteNumber(liveToday.heating);
      const liveDhw = toFiniteNumber(liveToday.dhw);
      if (liveStarts !== null) starts = Math.max(0, Math.round(liveStarts));
      if (liveHeating !== null) heating = Math.max(0, Math.round(liveHeating));
      if (liveDhw !== null) dhw = Math.max(0, Math.round(liveDhw));
    }

    // Derive total from heating + dhw if starts_total is missing
    if (starts === null && (heating !== null || dhw !== null)) {
      starts = (heating ?? 0) + (dhw ?? 0);
    }

    return {
      dateKey,
      isToday,
      starts,
      heating,
      dhw,
      outdoorTemp,
    };
  });

  // Totals across all displayed rows
  const sumField = (field) => {
    const vals = rows.map((r) => r[field]).filter((v) => v !== null);
    if (vals.length === 0) return null;
    return vals.reduce((acc, v) => acc + v, 0);
  };

  const meanField = (list, field) => {
    const vals = list.map((r) => r[field]).filter((v) => v !== null);
    if (vals.length === 0) return null;
    return vals.reduce((acc, v) => acc + v, 0) / vals.length;
  };

  const totals = {
    starts: sumField("starts"),
    heating: sumField("heating"),
    dhw: sumField("dhw"),
    outdoorTemp: meanField(rows, "outdoorTemp"),
  };

  // Averages across full (completed) days with data; fallback to all rows if no full day has data yet
  const fullDayRows = rows.filter((r) => !r.isToday && r.starts !== null);
  const avgSource = fullDayRows.length > 0 ? fullDayRows : rows.filter((r) => r.starts !== null);

  const averages = {
    fullDaysCount: fullDayRows.length,
    starts: meanField(avgSource, "starts"),
    heating: meanField(avgSource, "heating"),
    dhw: meanField(avgSource, "dhw"),
    outdoorTemp: meanField(avgSource, "outdoorTemp"),
  };

  return { rows, totals, averages };
}

if (typeof window !== "undefined" && typeof HTMLElement !== "undefined") {
  const EDITOR_SCHEMA = [
    {
      name: "device_id",
      selector: {
        device: {
          integration: "heatpump_cycle_counter",
        },
      },
    },
    {
      name: "outdoor_temp_entity",
      selector: { entity: { domain: "sensor", device_class: "temperature" } },
    },
    { name: "title", selector: { text: {} } },
    {
      name: "days",
      selector: { number: { min: 1, max: 31, mode: "box" } },
    },
    {
      name: "show_summary_kpis",
      selector: { boolean: {} },
    },
    {
      name: "show_average_row",
      selector: { boolean: {} },
    },
    {
      type: "expandable",
      title: "Manuelle Entitäts-Auswahl (optional)",
      schema: [
        {
          name: "starts_total_entity",
          selector: { entity: { domain: "sensor" } },
        },
        {
          name: "heating_starts_entity",
          selector: { entity: { domain: "sensor" } },
        },
        {
          name: "dhw_starts_entity",
          selector: { entity: { domain: "sensor" } },
        },
        {
          name: "starts_today_entity",
          selector: { entity: { domain: "sensor" } },
        },
        {
          name: "heating_starts_today_entity",
          selector: { entity: { domain: "sensor" } },
        },
        {
          name: "dhw_starts_today_entity",
          selector: { entity: { domain: "sensor" } },
        },
        {
          name: "mode_entity",
          selector: { entity: { domain: "sensor" } },
        },
        {
          name: "avg_duration_24h_entity",
          selector: { entity: { domain: "sensor" } },
        },
        {
          name: "avg_duration_7d_entity",
          selector: { entity: { domain: "sensor" } },
        },
      ],
    },
  ];

  const EDITOR_LABELS = {
    device_id: "Wärmepumpen-Gerät (übernimmt alle Zähler automatisch)",
    outdoor_temp_entity: "Außentemperatur-Sensor (optional)",
    title: "Kartentitel",
    days: "Vergangene Tage (Standard: 7)",
    show_summary_kpis: "KPI-Übersichtsleiste anzeigen",
    show_average_row: "Ø/Tag-Zeile anzeigen",
    starts_total_entity: "Starts gesamt (total_increasing)",
    heating_starts_entity: "Heiz-Starts gesamt",
    dhw_starts_entity: "Warmwasser-Starts gesamt",
    starts_today_entity: "Starts heute – Live",
    heating_starts_today_entity: "Heiz-Starts heute – Live",
    dhw_starts_today_entity: "Warmwasser-Starts heute – Live",
    mode_entity: "Betriebsmodus-Sensor",
    avg_duration_24h_entity: "Ø Taktlaufzeit 24h",
    avg_duration_7d_entity: "Ø Taktlaufzeit 7 Tage",
  };

  class HeatPumpCycleTableCardEditor extends HTMLElement {
    setConfig(config) {
      this._config = {
        title: "Wärmepumpe – Letzte 7 Tage",
        days: 7,
        show_summary_kpis: true,
        show_average_row: true,
        ...config,
      };
      this._render();
    }

    set hass(hass) {
      this._hass = hass;
      if (this._form) {
        this._form.hass = hass;
      }
    }

    _render() {
      if (!this._form) {
        this._form = document.createElement("ha-form");
        this._form.schema = EDITOR_SCHEMA;
        this._form.computeLabel = (schema) => EDITOR_LABELS[schema.name] || schema.name;
        this._form.addEventListener("value-changed", (ev) => {
          const next = { ...this._config, ...ev.detail.value };
          // Clean empty optional entity strings
          for (const key of Object.keys(next)) {
            if (next[key] === "" || next[key] === undefined) {
              delete next[key];
            }
          }
          this._config = next;
          this.dispatchEvent(
            new CustomEvent("config-changed", {
              detail: { config: next },
              bubbles: true,
              composed: true,
            })
          );
        });
        this.appendChild(this._form);
      }
      if (this._hass) this._form.hass = this._hass;
      this._form.data = this._config;
    }
  }

  class HeatPumpCycleTableCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._config = {};
      this._hass = null;
      this._stats = null;
      this._loading = false;
      this._error = null;
      this._lastFetch = 0;
      this._configKey = "";
      this._registryEntries = null;
      this._resolvedDeviceId = null;
      this._resolvingDevice = false;
    }

    static getConfigElement() {
      return document.createElement("heatpump-cycle-table-card-editor");
    }

    static getStubConfig() {
      return {
        title: "Wärmepumpe – Letzte 7 Tage",
        days: 7,
        device_id: "",
        show_summary_kpis: true,
        show_average_row: true,
      };
    }

    _effectiveConfig() {
      const cfg = this._config || {};
      if (!cfg.device_id) return cfg;
      const source = this._registryEntries || this._hass?.entities || null;
      return resolveEntitiesFromRegistry(source, cfg.device_id, cfg);
    }

    async _ensureDeviceResolved() {
      const deviceId = this._config?.device_id;
      if (!deviceId || !this._hass) return;
      if (this._resolvedDeviceId === deviceId || this._resolvingDevice) return;

      this._resolvingDevice = true;
      try {
        const list = await this._hass.callWS({
          type: "config/entity_registry/list",
        });
        if (Array.isArray(list)) {
          this._registryEntries = list;
        }
      } catch (_err) {
        // Non-admin users fall back cleanly to hass.entities
        this._registryEntries = this._hass.entities || [];
      } finally {
        this._resolvedDeviceId = deviceId;
        this._resolvingDevice = false;
      }
    }

    setConfig(config) {
      if (!config) {
        throw new Error("Invalid configuration");
      }
      this._config = {
        title: "Wärmepumpe – Letzte 7 Tage",
        days: 7,
        show_summary_kpis: true,
        show_average_row: true,
        ...config,
      };
      const nextKey = JSON.stringify([
        this._config.device_id,
        this._config.days,
        this._config.starts_total_entity,
        this._config.heating_starts_entity,
        this._config.dhw_starts_entity,
        this._config.outdoor_temp_entity,
      ]);
      if (nextKey !== this._configKey) {
        this._configKey = nextKey;
        this._lastFetch = 0;
        if (this._config.device_id !== this._resolvedDeviceId) {
          this._resolvedDeviceId = null;
        }
        if (this._hass) {
          this._fetchStatistics(true);
        }
      }
      this._render();
    }

    set hass(hass) {
      this._hass = hass;
      const nowMs = Date.now();
      if (!this._loading && nowMs - this._lastFetch > REFRESH_INTERVAL_MS) {
        this._fetchStatistics(false);
      }
      this._render();
    }

    getCardSize() {
      const days = Number(this._config.days ?? 7);
      return Math.max(4, Math.ceil((days + 5) / 2));
    }

    async _fetchStatistics(force = false) {
      if (!this._hass || (this._loading && !force)) return;
      await this._ensureDeviceResolved();
      const cfg = this._effectiveConfig();

      const statIds = [
        cfg.starts_total_entity,
        cfg.heating_starts_entity,
        cfg.dhw_starts_entity,
        cfg.outdoor_temp_entity,
      ].filter(Boolean);

      if (statIds.length === 0) {
        this._stats = {};
        this._error = null;
        this._render();
        return;
      }

      this._loading = true;
      this._error = null;
      this._render();

      const now = new Date();
      const days = Math.max(1, Math.min(31, Number(this._config.days ?? 7)));
      const start = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - days,
        0,
        0,
        0
      );

      try {
        const result = await this._hass.callWS({
          type: "recorder/statistics_during_period",
          start_time: start.toISOString(),
          end_time: now.toISOString(),
          statistic_ids: statIds,
          period: "day",
          types: ["change", "mean"],
        });
        this._stats = result || {};
        this._lastFetch = Date.now();
      } catch (err) {
        this._error = err?.message || String(err);
      } finally {
        this._loading = false;
        this._render();
      }
    }

    _stateValue(entityId) {
      if (!entityId || !this._hass) return null;
      const st = this._hass.states[entityId];
      if (!st || st.state === "unknown" || st.state === "unavailable") {
        return null;
      }
      return st.state;
    }

    _formatNum(val, decimals = 0) {
      if (val === null || val === undefined || Number.isNaN(val)) return "–";
      const locale = this._hass?.locale?.language || "de-DE";
      return Number(val).toLocaleString(locale, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
    }

    _renderModePill(cfg) {
      const mode = this._stateValue(cfg.mode_entity);
      if (!mode) return "";
      const map = {
        heating: { label: "Heizen", cls: "pill-heating" },
        dhw: { label: "Warmwasser", cls: "pill-dhw" },
        idle: { label: "Standby", cls: "pill-idle" },
      };
      const info = map[mode] || { label: mode, cls: "pill-idle" };
      return `<span class="pill ${info.cls}">${info.label}</span>`;
    }

    _render() {
      if (!this.shadowRoot) return;
      const cfg = this._effectiveConfig();
      const now = new Date();
      const locale = this._hass?.locale?.language || "de-DE";
      const timeStr = now.toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
      });

      const liveToday = {
        starts: this._stateValue(cfg.starts_today_entity),
        heating: this._stateValue(cfg.heating_starts_today_entity),
        dhw: this._stateValue(cfg.dhw_starts_today_entity),
      };

      const { rows, totals, averages } = buildDailyRows({
        stats: this._stats || {},
        config: cfg,
        liveToday,
        now,
      });

      const showHeating = Boolean(cfg.heating_starts_entity || cfg.heating_starts_today_entity);
      const showDhw = Boolean(cfg.dhw_starts_entity || cfg.dhw_starts_today_entity);
      const showOutdoor = Boolean(cfg.outdoor_temp_entity);

      const dur24h = toFiniteNumber(this._stateValue(cfg.avg_duration_24h_entity));
      const dur7d = toFiniteNumber(this._stateValue(cfg.avg_duration_7d_entity));
      const todayRow = rows[rows.length - 1];

      const kpisHtml = cfg.show_summary_kpis
        ? `
          <div class="kpi-grid">
            <div class="kpi">
              <div class="kpi-label">Heute</div>
              <div class="kpi-value">${this._formatNum(todayRow?.starts, 0)}</div>
            </div>
            <div class="kpi">
              <div class="kpi-label">Ø / Tag</div>
              <div class="kpi-value">${this._formatNum(averages.starts, 1)}</div>
            </div>
            ${
              cfg.avg_duration_24h_entity
                ? `<div class="kpi">
                    <div class="kpi-label">Ø Laufzeit 24h</div>
                    <div class="kpi-value">${dur24h !== null ? `${this._formatNum(dur24h, 1)} min` : "–"}</div>
                  </div>`
                : ""
            }
            ${
              cfg.avg_duration_7d_entity
                ? `<div class="kpi">
                    <div class="kpi-label">Ø Laufzeit 7T</div>
                    <div class="kpi-value">${dur7d !== null ? `${this._formatNum(dur7d, 1)} min` : "–"}</div>
                  </div>`
                : ""
            }
          </div>
        `
        : "";

      const missingConfig =
        !cfg.device_id && !cfg.starts_total_entity && !cfg.heating_starts_entity;

      const bodyRowsHtml = rows
        .map((r) => {
          const dateLabel = formatDateLabel(r.dateKey, locale);
          const todayBadge = r.isToday
            ? `<span class="today-tag">bis ${timeStr}</span>`
            : "";
          return `
            <tr class="${r.isToday ? "row-today" : ""}">
              <td class="col-date">${dateLabel} ${todayBadge}</td>
              <td class="col-num col-total">${this._formatNum(r.starts, 0)}</td>
              ${showHeating ? `<td class="col-num col-heat">${this._formatNum(r.heating, 0)}</td>` : ""}
              ${showDhw ? `<td class="col-num col-dhw">${this._formatNum(r.dhw, 0)}</td>` : ""}
              ${
                showOutdoor
                  ? `<td class="col-num col-temp">${
                      r.outdoorTemp !== null ? `${this._formatNum(r.outdoorTemp, 1)} °C` : "–"
                    }</td>`
                  : ""
              }
            </tr>
          `;
        })
        .join("");

      const totalRowHtml = `
        <tr class="row-summary">
          <td class="col-date">Gesamt</td>
          <td class="col-num col-total">${this._formatNum(totals.starts, 0)}</td>
          ${showHeating ? `<td class="col-num col-heat">${this._formatNum(totals.heating, 0)}</td>` : ""}
          ${showDhw ? `<td class="col-num col-dhw">${this._formatNum(totals.dhw, 0)}</td>` : ""}
          ${
            showOutdoor
              ? `<td class="col-num col-temp">${
                  totals.outdoorTemp !== null
                    ? `${this._formatNum(totals.outdoorTemp, 1)} °C`
                    : "–"
                }</td>`
              : ""
          }
        </tr>
      `;

      const avgRowHtml = cfg.show_average_row
        ? `
          <tr class="row-avg">
            <td class="col-date">Ø / Tag${
              averages.fullDaysCount > 0 ? ` <span class="muted">(${averages.fullDaysCount} volle Tage)</span>` : ""
            }</td>
            <td class="col-num">${this._formatNum(averages.starts, 1)}</td>
            ${showHeating ? `<td class="col-num">${this._formatNum(averages.heating, 1)}</td>` : ""}
            ${showDhw ? `<td class="col-num">${this._formatNum(averages.dhw, 1)}</td>` : ""}
            ${showOutdoor ? `<td class="col-num"></td>` : ""}
          </tr>
        `
        : "";

      this.shadowRoot.innerHTML = `
        <style>
          :host {
            display: block;
          }
          ha-card {
            padding: 16px;
            color: var(--primary-text-color);
          }
          .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 12px;
          }
          .title-wrap {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
          }
          .title {
            font-size: 1.1rem;
            font-weight: 600;
            margin: 0;
          }
          .refresh-btn {
            background: transparent;
            border: none;
            color: var(--secondary-text-color);
            cursor: pointer;
            padding: 4px 6px;
            border-radius: 6px;
            font-size: 1rem;
            line-height: 1;
          }
          .refresh-btn:hover {
            background: var(--secondary-background-color);
            color: var(--primary-text-color);
          }
          .pill {
            font-size: 0.72rem;
            font-weight: 600;
            padding: 2px 8px;
            border-radius: 999px;
            letter-spacing: 0.02em;
          }
          .pill-heating {
            background: rgba(3, 169, 244, 0.18);
            color: #03a9f4;
          }
          .pill-dhw {
            background: rgba(255, 112, 67, 0.2);
            color: #ff7043;
          }
          .pill-idle {
            background: var(--secondary-background-color);
            color: var(--secondary-text-color);
          }
          .kpi-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
            gap: 8px;
            margin-bottom: 14px;
          }
          .kpi {
            background: var(--secondary-background-color);
            border-radius: 10px;
            padding: 8px 10px;
          }
          .kpi-label {
            font-size: 0.72rem;
            color: var(--secondary-text-color);
            margin-bottom: 2px;
          }
          .kpi-value {
            font-size: 1.05rem;
            font-weight: 600;
          }
          .table-wrap {
            overflow-x: auto;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 0.88rem;
          }
          th {
            text-align: left;
            font-weight: 600;
            font-size: 0.76rem;
            color: var(--secondary-text-color);
            padding: 6px 8px;
            border-bottom: 1px solid var(--divider-color);
            white-space: nowrap;
          }
          th.col-num, td.col-num {
            text-align: right;
            font-variant-numeric: tabular-nums;
          }
          td {
            padding: 7px 8px;
            border-bottom: 1px solid var(--divider-color);
            white-space: nowrap;
          }
          tbody tr:last-child td {
            border-bottom: none;
          }
          .col-total {
            font-weight: 600;
          }
          .col-heat {
            color: var(--info-color, #03a9f4);
          }
          .col-dhw {
            color: var(--warning-color, #ff7043);
          }
          .col-temp {
            color: var(--secondary-text-color);
          }
          .row-today {
            background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.06);
          }
          .today-tag {
            font-size: 0.72rem;
            color: var(--secondary-text-color);
            margin-left: 4px;
          }
          .row-summary td {
            border-top: 2px solid var(--divider-color);
            font-weight: 700;
            padding-top: 9px;
          }
          .row-avg td {
            border-bottom: none;
            color: var(--secondary-text-color);
            font-size: 0.82rem;
            padding-top: 4px;
          }
          .muted {
            color: var(--secondary-text-color);
            font-weight: 400;
          }
          .notice {
            padding: 12px;
            border-radius: 8px;
            background: var(--secondary-background-color);
            color: var(--secondary-text-color);
            font-size: 0.86rem;
          }
          .error {
            color: var(--error-color, #db4437);
          }
        </style>
        <ha-card>
          <div class="header">
            <div class="title-wrap">
              <h2 class="title">${cfg.title || "Wärmepumpe"}</h2>
              ${this._renderModePill(cfg)}
            </div>
            <button class="refresh-btn" title="Aktualisieren" aria-label="Aktualisieren">↻</button>
          </div>
          ${
            missingConfig
              ? `<div class="notice">Bitte wähle dein <strong>Wärmepumpen-Gerät</strong> (oder manuell <code>starts_total_entity</code>) in den Karteneinstellungen aus.</div>`
              : this._error
                ? `<div class="notice error">Fehler beim Laden der Statistiken: ${this._error}</div>`
                : `
                  ${kpisHtml}
                  <div class="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Datum</th>
                          <th class="col-num">Starts gesamt</th>
                          ${showHeating ? `<th class="col-num">Heizen</th>` : ""}
                          ${showDhw ? `<th class="col-num">Warmwasser</th>` : ""}
                          ${showOutdoor ? `<th class="col-num">Ø Außentemp.</th>` : ""}
                        </tr>
                      </thead>
                      <tbody>
                        ${bodyRowsHtml}
                        ${totalRowHtml}
                        ${avgRowHtml}
                      </tbody>
                    </table>
                  </div>
                `
          }
        </ha-card>
      `;

      const btn = this.shadowRoot.querySelector(".refresh-btn");
      if (btn) {
        btn.addEventListener("click", () => this._fetchStatistics(true));
      }
    }
  }

  if (!customElements.get("heatpump-cycle-table-card-editor")) {
    customElements.define(
      "heatpump-cycle-table-card-editor",
      HeatPumpCycleTableCardEditor
    );
  }
  if (!customElements.get("heatpump-cycle-table-card")) {
    customElements.define("heatpump-cycle-table-card", HeatPumpCycleTableCard);
  }

  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "heatpump-cycle-table-card",
    name: "Heat Pump Cycle Table Card",
    description:
      "7-day summary table of heat pump starts (total, heating, hot water) and average outdoor temperature.",
    preview: true,
    documentationURL: "https://github.com/it00x32/ha-heatpump-cycle-table-card",
  });

  console.info(
    `%c HEATPUMP-CYCLE-TABLE-CARD %c v${CARD_VERSION} `,
    "color: white; background: #03a9f4; font-weight: 700;",
    "color: #03a9f4; background: #1c2536; font-weight: 700;"
  );
}
