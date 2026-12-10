from pipeline.src import indexing


def _frame(frame_id, timestamp, zone, caption, objects):
    return {
        "frame_id": frame_id, "timestamp": timestamp, "zone": zone,
        "vlm": {"caption": caption, "objects": objects, "behavior": "", "people_count": 0, "vehicle_count": 0, "lighting": "day"},
    }


FRAMES = [
    _frame("F1", "2026-12-09T09:15:30", "driveway", "A blue Ford F150 pickup truck enters the driveway.",
           [{"category": "vehicle", "subtype": "pickup truck", "color": "blue", "make_model_guess": "Ford F150"}]),
    _frame("F2", "2026-12-09T12:00:00", "front_porch", "A mail carrier approaches on foot.",
           [{"category": "person", "subtype": "mail carrier", "color": None, "make_model_guess": None}]),
    _frame("F3", "2026-12-10T00:10:00", "main_gate", "A person in a dark hoodie loiters near the gate.",
           [{"category": "person", "subtype": "person in dark hoodie", "color": None, "make_model_guess": None}]),
]


def test_filter_by_zone():
    assert [f["frame_id"] for f in indexing.filter_by_zone(FRAMES, "driveway")] == ["F1"]


def test_filter_by_time_range():
    result = indexing.filter_by_time(FRAMES, start="2026-12-09T10:00:00", end="2026-12-09T23:59:59")
    assert [f["frame_id"] for f in result] == ["F2"]


def test_filter_by_object_keyword_matches_make_model():
    result = indexing.filter_by_object_keyword(FRAMES, "F150")
    assert [f["frame_id"] for f in result] == ["F1"]


def test_filter_by_object_keyword_matches_category():
    result = indexing.filter_by_object_keyword(FRAMES, "person")
    assert {f["frame_id"] for f in result} == {"F2", "F3"}


def test_semantic_search_ranks_by_similarity(monkeypatch):
    # stub out the network call - these fixed vectors make frame F1 the
    # obvious best match for a query about "truck", without hitting the API.
    fake_embeddings = {"F1": [1.0, 0.0], "F2": [0.0, 1.0], "F3": [0.0, 0.9]}
    monkeypatch.setattr(indexing.gc, "embed_text", lambda text: [1.0, 0.0])
    top = indexing.semantic_search("show me truck events", FRAMES, fake_embeddings, top_k=1)
    assert top[0]["frame_id"] == "F1"
