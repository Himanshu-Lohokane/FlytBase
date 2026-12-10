from pipeline.src import events


def test_truck_logged_correctly_and_entered_twice(truck_twice_frames):
    evs = events.build_events(truck_twice_frames)
    vehicle_events = [e for e in evs if e["category"] == "vehicle"]
    assert len(vehicle_events) == 1, "the two visits should be one entity, not two"

    truck = vehicle_events[0]
    assert "ford f150" in truck["description"].lower() or "f150" in truck["description"].lower()
    assert truck["total_occurrences"] == 2, "entered twice today"
    assert truck["occurrences"][0]["enter_time"] == "2026-12-09T09:15:30"
    assert truck["occurrences"][1]["enter_time"] == "2026-12-09T16:40:00"


def test_occurrence_spans_zone_change_within_same_visit(truck_twice_frames):
    evs = events.build_events(truck_twice_frames)
    truck = next(e for e in evs if e["category"] == "vehicle")
    second_visit = truck["occurrences"][1]
    # F3 is at driveway, F4 (same visit, 10 min later) is at main_gate -
    # it must still be ONE occurrence, not two.
    assert second_visit["frame_ids"] == ["F3", "F4"]
    assert second_visit["exit_time"] == "2026-12-09T16:50:00"


def test_distinct_simultaneous_people_are_not_merged(normal_daytime_frames):
    evs = events.build_events(normal_daytime_frames)
    people = [e for e in evs if e["category"] == "person"]
    assert len(people) == 2, "mail carrier and landscaper are different people in different zones"
    descriptions = {e["description"] for e in people}
    assert "mail carrier" in descriptions
    assert "landscaper" in descriptions


def test_loitering_person_merges_into_one_continuous_occurrence(midnight_loitering_frames):
    evs = events.build_events(midnight_loitering_frames)
    people = [e for e in evs if e["category"] == "person"]
    assert len(people) == 1
    occ = people[0]["occurrences"][0]
    assert occ["duration_minutes"] == 19.0
    assert len(occ["frame_ids"]) == 4
