import { describe, it, expect } from "vitest";
import { buildEvents } from "@/lib/aggregate";
import { buildAllAlerts, ruleSuspiciousVehicle } from "@/lib/alertRules";
import { truckTwiceFrames, midnightLoiteringFrames, normalDaytimeFrames, suspiciousVehicleFrames } from "./fixtures";

const PERIMETER_ZONES = ["perimeter_east", "perimeter_west"];
const KNOWN_VEHICLES = ["blue Ford F150 pickup truck"];

describe("alert rules", () => {
  it("raises a critical loitering alert at midnight (the assignment's own example)", () => {
    const frames = midnightLoiteringFrames();
    const events = buildEvents(frames, { zoneIsInformative: true });
    const alerts = buildAllAlerts({ frames, events });
    const loitering = alerts.filter((a) => a.type === "loitering");
    expect(loitering).toHaveLength(1);
    expect(loitering[0].severity).toBe("critical");
    expect(loitering[0].zone).toBe("main_gate");
    expect(loitering[0].message).toContain("00:10");
  });

  it("raises no alert for routine, brief daytime visitors", () => {
    const frames = normalDaytimeFrames();
    const events = buildEvents(frames, { zoneIsInformative: true });
    const alerts = buildAllAlerts({ frames, events });
    expect(alerts).toEqual([]);
  });

  it("raises suspicious_vehicle and perimeter_night_activity for an unknown vehicle + people at a perimeter zone at night", () => {
    const frames = suspiciousVehicleFrames();
    const events = buildEvents(frames, { zoneIsInformative: true });
    const alerts = buildAllAlerts({ frames, events, perimeterZones: PERIMETER_ZONES, knownVehicleDescriptions: KNOWN_VEHICLES });
    const types = new Set(alerts.map((a) => a.type));
    expect(types.has("suspicious_vehicle")).toBe(true);
    expect(types.has("perimeter_night_activity")).toBe(true);
    expect(alerts.filter((a) => a.type !== "recurrence").every((a) => a.severity === "critical")).toBe(true);
  });

  it("never flags the resident's own known vehicle as suspicious", () => {
    const frames = truckTwiceFrames();
    const events = buildEvents(frames, { zoneIsInformative: true });
    const alerts = ruleSuspiciousVehicle(events, KNOWN_VEHICLES, PERIMETER_ZONES, frames);
    expect(alerts).toEqual([]);
  });

  it("raises a warning safety alert on low battery return", () => {
    const telemetry = [
      { patrol_id: "P9", timestamp: "2026-12-10T03:00:00", zone: "backyard", lat: 0, lon: 0, alt_m: 15, battery_pct: 18, speed_mps: 1, heading_deg: 0 },
    ];
    const alerts = buildAllAlerts({ frames: [], events: [], telemetry });
    const safety = alerts.filter((a) => a.type === "telemetry_safety");
    expect(safety).toHaveLength(1);
    expect(safety[0].severity).toBe("warning");
  });

  it("raises no alert when battery is healthy", () => {
    const telemetry = [
      { patrol_id: "P1", timestamp: "2026-12-09T06:00:00", zone: "backyard", lat: 0, lon: 0, alt_m: 15, battery_pct: 95, speed_mps: 1, heading_deg: 0 },
    ];
    const alerts = buildAllAlerts({ frames: [], events: [], telemetry });
    expect(alerts).toEqual([]);
  });

  it("flags a recurring entity as informational, not as a security alert", () => {
    const frames = truckTwiceFrames();
    const events = buildEvents(frames, { zoneIsInformative: true });
    const alerts = buildAllAlerts({ frames, events });
    const recurrence = alerts.find((a) => a.type === "recurrence");
    expect(recurrence?.severity).toBe("info");
  });
});
