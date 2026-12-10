from pipeline.src import events, alert_rules


def test_alert_raised_at_midnight_for_loitering(midnight_loitering_frames):
    evs = events.build_events(midnight_loitering_frames)
    alerts = alert_rules.build_all_alerts(midnight_loitering_frames, evs, [])
    loitering = [a for a in alerts if a["type"] == "loitering"]
    assert len(loitering) == 1
    assert loitering[0]["severity"] == "critical", "midnight loitering must be critical, not a warning"
    assert loitering[0]["zone"] == "main_gate"
    assert "00:1" in loitering[0]["message"] or "00:10" in loitering[0]["message"]


def test_no_loitering_alert_for_brief_daytime_visitors(normal_daytime_frames):
    evs = events.build_events(normal_daytime_frames)
    alerts = alert_rules.build_all_alerts(normal_daytime_frames, evs, [])
    assert alerts == [], "routine, brief, daytime visits must not raise any alert"


def test_suspicious_vehicle_alert_for_unknown_vehicle_at_perimeter_at_night(suspicious_vehicle_frames):
    evs = events.build_events(suspicious_vehicle_frames)
    alerts = alert_rules.build_all_alerts(suspicious_vehicle_frames, evs, [])
    types = {a["type"] for a in alerts}
    assert "suspicious_vehicle" in types
    assert "perimeter_night_activity" in types
    assert all(a["severity"] == "critical" for a in alerts)


def test_known_vehicle_is_never_flagged_suspicious(truck_twice_frames):
    # Even if we evaluate the rule directly against a known vehicle's events,
    # it must never fire - this is what keeps the system from crying wolf on
    # the resident's own truck.
    evs = events.build_events(truck_twice_frames)
    alerts = alert_rules.rule_suspicious_vehicle(evs)
    assert alerts == []


def test_low_battery_raises_safety_alert(low_battery_telemetry):
    alerts = alert_rules.build_all_alerts([], [], low_battery_telemetry)
    safety = [a for a in alerts if a["type"] == "telemetry_safety"]
    assert len(safety) == 1
    assert safety[0]["severity"] == "warning"


def test_healthy_battery_raises_no_alert(healthy_battery_telemetry):
    alerts = alert_rules.build_all_alerts([], [], healthy_battery_telemetry)
    assert alerts == []
