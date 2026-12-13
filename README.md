<p align="center">
  <img src="assets/logo.png" alt="Heat Pump Cycle Table Card Logo" width="160" />
</p>

# Heat Pump Cycle Table Card

[![hacs_badge](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://github.com/hacs/integration)

Eine HACS-kompatible **Lovelace Dashboard-Karte** für Home Assistant, die eine kompakte 7-Tage-Übersichtstabelle (konfigurierbar 1–31 Tage) deiner Wärmepumpen-Starts anzeigt – perfekt abgestimmt auf die Integration [Heat Pump Cycle Counter](https://github.com/it00x32/ha-heatpump-cycle-counter).

## Features

- **Kein SQL, keine Template-Sensoren nötig**: Liest die Tageswerte direkt über Home Assistants eingebaute Langzeitstatistiken (`recorder/statistics_during_period`, `period: "day"`).
- **Tabellenspalten**: `Datum`, `Starts gesamt`, `Heizen`, `Warmwasser`, `Ø Außentemp.` + **Gesamt**-Zeile und **Ø / Tag**-Zeile (berechnet über abgeschlossene volle Tage).
- **Live-Aktualisierung für heute**: Nutzt optional `starts_today`, `heating_starts_today` und `dhw_starts_today`, sodass der aktuelle Tag ohne Verzögerung angezeigt wird.
- **Optionale KPI-Leiste & Status-Badge**: Zeigt *Heute*, *Ø / Tag*, *Ø Taktlaufzeit 24h* & *7 Tage* sowie den aktuellen Betriebsmodus (*Heizen* / *Warmwasser* / *Standby*).
- **Visueller Karten-Editor**: Komplett über die Home-Assistant-Dashboard-UI konfigurierbar (inkl. Entitäts-Auswahl).
- **Hell- & Dunkelmodus**: Übernimmt automatisch die CSS-Variablen deines Home-Assistant-Themes.

## Installation

### Über HACS (empfohlen)
1. In Home Assistant **HACS → Frontend** (bzw. *Benutzerdefinierte Repositories*) öffnen.
2. Repository-URL `https://github.com/it00x32/ha-heatpump-cycle-table-card` mit Kategorie **Dashboard / Lovelace** hinzufügen.
3. **Heat Pump Cycle Table Card** herunterladen und Browser-Cache neu laden.
4. Im Dashboard auf **Karte hinzufügen** klicken und nach **Heat Pump Cycle Table Card** suchen.

### Manuelle Installation
1. `heatpump-cycle-table-card.js` nach `/config/www/heatpump-cycle-table-card.js` kopieren.
2. Unter **Einstellungen → Dashboards → ⋮ → Ressourcen** als JavaScript-Modul `/local/heatpump-cycle-table-card.js` hinzufügen.

## Konfiguration

### Empfohlen: 1-Klick-Geräteauswahl (UI-Editor)
Wähle im visuellen Karten-Editor einfach dein **Wärmepumpen-Gerät** aus der Integration *Heat Pump Cycle Counter* aus (z. B. `Wärmepumpe H13`). Alle 9 Entitäten (*Starts gesamt/heute*, *Heizen*, *Warmwasser*, *Betriebsmodus*, *Ø Taktlaufzeit 24h & 7T*) werden automatisch erkannt und zugeordnet! Optional kannst du zusätzlich deinen Außentemperatur-Sensor wählen.

### Beispiel-Konfiguration (YAML – mit Gerät)

```yaml
type: custom:heatpump-cycle-table-card
title: Wärmepumpe – Letzte 7 Tage
days: 7
device_id: DEINE_GERAETE_ID
outdoor_temp_entity: sensor.h13_outdoor_temperature
show_summary_kpis: true
show_average_row: true
```

### Alternative: Manuelle Entitäts-Konfiguration (YAML)

```yaml
type: custom:heatpump-cycle-table-card
title: Wärmepumpe – Letzte 7 Tage
days: 7
starts_total_entity: sensor.warmepumpe_h13_starts_gesamt
heating_starts_entity: sensor.warmepumpe_h13_heiz_starts_gesamt
dhw_starts_entity: sensor.warmepumpe_h13_warmwasser_starts_gesamt
starts_today_entity: sensor.warmepumpe_h13_starts_heute
heating_starts_today_entity: sensor.warmepumpe_h13_heiz_starts_heute
dhw_starts_today_entity: sensor.warmepumpe_h13_warmwasser_starts_heute
outdoor_temp_entity: sensor.h13_outdoor_temperature
mode_entity: sensor.warmepumpe_h13_betriebsmodus
avg_duration_24h_entity: sensor.warmepumpe_h13_o_taktlaufzeit_24h
avg_duration_7d_entity: sensor.warmepumpe_h13_o_taktlaufzeit_7_tage
show_summary_kpis: true
show_average_row: true
```

## Tests ausführen

```bash
node --test tests/test_aggregation.mjs
```
