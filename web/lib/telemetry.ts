// Simulated drone telemetry, aligned to the same timestamps as the frames.
import { PROPERTY, ZONES, dateForPatrol, type Patrol } from "./scenario";
import type { TelemetryPoint } from "./types";

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
function randInt(min: number, max: number): number {
  return Math.floor(rand(min, max + 1));
}

export function buildTelemetry(patrols: Patrol[]): TelemetryPoint[] {
  const points: TelemetryPoint[] = [];
  let battery = 100;

  for (const patrol of patrols) {
    const frames = patrol.frames;
    if (!frames.length) continue;
    const date = dateForPatrol(patrol.patrolId);
    const n = frames.length;
    const batteryStart = battery;
    const batteryEnd = patrol.lowBatteryReturn ?? Math.max(batteryStart - randInt(4, 9), 15);

    frames.forEach((frame, i) => {
      const zoneCfg = ZONES[frame.zone];
      const lat = PROPERTY.home_lat + zoneCfg.offset[0] + rand(-0.00002, 0.00002);
      const lon = PROPERTY.home_lon + zoneCfg.offset[1] + rand(-0.00002, 0.00002);
      const alt = zoneCfg.patrolAltM + rand(-1.5, 1.5);
      const frac = n > 1 ? i / (n - 1) : 1.0;
      const batt = Math.round((batteryStart - frac * (batteryStart - batteryEnd)) * 10) / 10;
      points.push({
        patrol_id: patrol.patrolId,
        timestamp: `${date}T${frame.time}`,
        zone: frame.zone,
        lat: Math.round(lat * 1e6) / 1e6,
        lon: Math.round(lon * 1e6) / 1e6,
        alt_m: Math.round(alt * 10) / 10,
        battery_pct: batt,
        speed_mps: Math.round(rand(0.5, 4.0) * 10) / 10,
        heading_deg: randInt(0, 359),
      });
    });
    battery = batteryEnd;
  }
  return points;
}
