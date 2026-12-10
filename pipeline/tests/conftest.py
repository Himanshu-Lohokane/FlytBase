"""Shared fixtures: hand-built frames/telemetry that exercise the exact
behaviors the assignment calls out ("truck logged correctly", "alert raised
at midnight") without making any network calls - these test the
deterministic aggregation/alerting logic, not Gemini itself."""
import pytest


def _frame(frame_id, patrol_id, timestamp, zone, objects, people_count=None, vehicle_count=None, lighting="day"):
    return {
        "frame_id": frame_id,
        "patrol_id": patrol_id,
        "timestamp": timestamp,
        "zone": zone,
        "vlm": {
            "caption": "test frame",
            "objects": objects,
            "people_count": people_count if people_count is not None else sum(1 for o in objects if o["category"] == "person"),
            "vehicle_count": vehicle_count if vehicle_count is not None else sum(1 for o in objects if o["category"] == "vehicle"),
            "behavior": "test",
            "lighting": lighting,
        },
    }


def _truck(color="blue", make_model="Ford F150"):
    return {"category": "vehicle", "subtype": "pickup truck", "color": color, "make_model_guess": make_model}


def _person(subtype="person"):
    return {"category": "person", "subtype": subtype, "color": None, "make_model_guess": None}


@pytest.fixture
def truck_twice_frames():
    """The assignment's own example: "a blue Ford F150 entered twice today"."""
    return [
        _frame("F1", "P1", "2026-12-09T09:15:30", "driveway", [_truck()]),
        _frame("F2", "P1", "2026-12-09T09:20:00", "driveway", [_truck()]),
        _frame("F3", "P2", "2026-12-09T16:40:00", "driveway", [_truck()]),
        _frame("F4", "P2", "2026-12-09T16:50:00", "main_gate", [_truck()]),
    ]


@pytest.fixture
def midnight_loitering_frames():
    """The assignment's own example: "person loitering near the main gate at midnight"."""
    return [
        _frame("F10", "P8", "2026-12-10T00:10:00", "main_gate", [_person("person in dark hoodie")], lighting="night"),
        _frame("F11", "P8", "2026-12-10T00:15:00", "main_gate", [_person("person in dark hoodie")], lighting="night"),
        _frame("F12", "P8", "2026-12-10T00:22:00", "main_gate", [_person("person in dark hoodie")], lighting="night"),
        _frame("F13", "P8", "2026-12-10T00:29:00", "main_gate", [_person("person in dark hoodie")], lighting="night"),
    ]


@pytest.fixture
def normal_daytime_frames():
    """Distinct, brief, unrelated visitors - should log but never alert."""
    return [
        _frame("F20", "P3", "2026-12-09T12:00:00", "front_porch", [_person("mail carrier")]),
        _frame("F21", "P3", "2026-12-09T12:03:30", "backyard", [_person("landscaper")]),
    ]


@pytest.fixture
def suspicious_vehicle_frames():
    return [
        _frame("F30", "P7", "2026-12-09T22:35:00", "perimeter_west", [{"category": "vehicle", "subtype": "sedan", "color": "dark", "make_model_guess": None}], lighting="night"),
        _frame("F31", "P7", "2026-12-09T22:38:00", "perimeter_west", [
            {"category": "vehicle", "subtype": "sedan", "color": "dark", "make_model_guess": None},
            _person("unidentified person"),
            _person("unidentified person"),
        ], lighting="night"),
    ]


@pytest.fixture
def low_battery_telemetry():
    return [
        {"patrol_id": "P9", "timestamp": "2026-12-10T03:00:00", "zone": "backyard", "lat": 0, "lon": 0, "alt_m": 15, "battery_pct": 18.0, "speed_mps": 1.0, "heading_deg": 0},
    ]


@pytest.fixture
def healthy_battery_telemetry():
    return [
        {"patrol_id": "P1", "timestamp": "2026-12-09T06:00:00", "zone": "backyard", "lat": 0, "lon": 0, "alt_m": 15, "battery_pct": 95.0, "speed_mps": 1.0, "heading_deg": 0},
    ]
