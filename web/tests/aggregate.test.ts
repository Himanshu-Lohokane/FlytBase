import { describe, it, expect } from "vitest";
import { buildEvents } from "@/lib/aggregate";
import { truckTwiceFrames, midnightLoiteringFrames, normalDaytimeFrames } from "./fixtures";

describe("buildEvents (multi-zone patrol day)", () => {
  it("logs the truck correctly and merges the two visits into one entity, entered twice", () => {
    const events = buildEvents(truckTwiceFrames(), { zoneIsInformative: true });
    const vehicleEvents = events.filter((e) => e.category === "vehicle");
    expect(vehicleEvents).toHaveLength(1);

    const truck = vehicleEvents[0];
    expect(truck.description.toLowerCase()).toContain("f150");
    expect(truck.total_occurrences).toBe(2);
    expect(truck.occurrences[0].enter_time).toBe("2026-12-09T09:15:30");
    expect(truck.occurrences[1].enter_time).toBe("2026-12-09T16:40:00");
  });

  it("keeps one occurrence across a zone change within the same visit", () => {
    const events = buildEvents(truckTwiceFrames(), { zoneIsInformative: true });
    const truck = events.find((e) => e.category === "vehicle")!;
    const secondVisit = truck.occurrences[1];
    expect(secondVisit.frame_ids).toEqual(["F3", "F4"]);
    expect(secondVisit.exit_time).toBe("2026-12-09T16:50:00");
  });

  it("does not merge two different people who are simultaneous in different zones", () => {
    const events = buildEvents(normalDaytimeFrames(), { zoneIsInformative: true });
    const people = events.filter((e) => e.category === "person");
    expect(people).toHaveLength(2);
    const descriptions = new Set(people.map((e) => e.description));
    expect(descriptions.has("mail carrier")).toBe(true);
    expect(descriptions.has("landscaper")).toBe(true);
  });

  it("merges a loitering person's repeated sightings into one continuous occurrence", () => {
    const events = buildEvents(midnightLoiteringFrames(), { zoneIsInformative: true });
    const people = events.filter((e) => e.category === "person");
    expect(people).toHaveLength(1);
    const occ = people[0].occurrences[0];
    expect(occ.duration_minutes).toBe(19);
    expect(occ.frame_ids).toHaveLength(4);
  });
});
