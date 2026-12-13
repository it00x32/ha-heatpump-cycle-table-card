import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDailyRows,
  parseStatTimestamp,
  toLocalDateKey,
} from "../heatpump-cycle-table-card.js";

test("parseStatTimestamp handles ms epoch, s epoch, and ISO strings", () => {
  const iso = "2026-12-06T00:00:00+01:00";
  const expectedMs = new Date(iso).getTime();
  assert.equal(parseStatTimestamp(iso).getTime(), expectedMs);
  assert.equal(parseStatTimestamp(expectedMs).getTime(), expectedMs);
  assert.equal(parseStatTimestamp(Math.floor(expectedMs / 1000)).getTime(), expectedMs);
});

test("buildDailyRows aggregates 7 full days + live today accurately", () => {
  const now = new Date(2026, 11, 13, 10, 0, 0); // 13.12.2026 10:00 local

  const dayStart = (day) => new Date(2026, 11, day, 0, 0, 0).getTime();

  const stats = {
    "sensor.wp_starts_total": [
      { start: dayStart(6), change: 10 },
      { start: dayStart(7), change: 14 },
      { start: dayStart(8), change: 10 },
      { start: dayStart(9), change: 13 },
      { start: dayStart(10), change: 13 },
      { start: dayStart(11), change: 14 },
      { start: dayStart(12), change: 13 },
      { start: dayStart(13), change: 5 }, // stale hourly stat
    ],
    "sensor.wp_heating_total": [
      { start: dayStart(6), change: 9 },
      { start: dayStart(7), change: 13 },
      { start: dayStart(8), change: 9 },
      { start: dayStart(9), change: 12 },
      { start: dayStart(10), change: 12 },
      { start: dayStart(11), change: 14 },
      { start: dayStart(12), change: 12 },
      { start: dayStart(13), change: 5 },
    ],
    "sensor.wp_dhw_total": [
      { start: dayStart(6), change: 1 },
      { start: dayStart(7), change: 1 },
      { start: dayStart(8), change: 1 },
      { start: dayStart(9), change: 1 },
      { start: dayStart(10), change: 1 },
      { start: dayStart(11), change: 0 },
      { start: dayStart(12), change: 1 },
      { start: dayStart(13), change: 0 },
    ],
    "sensor.outdoor": [
      { start: dayStart(6), mean: 1.2 },
      { start: dayStart(7), mean: 1.4 },
      { start: dayStart(8), mean: 1.7 },
      { start: dayStart(9), mean: 3.0 },
      { start: dayStart(10), mean: 5.7 },
      { start: dayStart(11), mean: 5.8 },
      { start: dayStart(12), mean: 2.9 },
      { start: dayStart(13), mean: 0.3 },
    ],
  };

  const result = buildDailyRows({
    stats,
    config: {
      days: 7,
      starts_total_entity: "sensor.wp_starts_total",
      heating_starts_entity: "sensor.wp_heating_total",
      dhw_starts_entity: "sensor.wp_dhw_total",
      outdoor_temp_entity: "sensor.outdoor",
    },
    // Live today overrides stale hourly stat (6 instead of 5)
    liveToday: { starts: "6", heating: "6", dhw: "0" },
    now,
  });

  assert.equal(result.rows.length, 8);
  assert.equal(result.rows[0].dateKey, toLocalDateKey(new Date(2026, 11, 6)));
  assert.equal(result.rows[7].isToday, true);
  assert.equal(result.rows[7].starts, 6);

  // Totals: 87 (full days) + 6 (today) = 93
  assert.equal(result.totals.starts, 93);
  assert.equal(result.totals.heating, 87);
  assert.equal(result.totals.dhw, 6);

  // Averages over 7 full days: 87 / 7 = 12.4285...
  assert.equal(result.averages.fullDaysCount, 7);
  assert.ok(Math.abs(result.averages.starts - 87 / 7) < 1e-6);
});
