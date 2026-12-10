"""Extracts and resizes the real-video frames referenced in scenario.py."""
import os
import cv2

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(HERE, "..", "data")
RAW_VIDEO = os.path.join(DATA_DIR, "raw_video.mp4")
FRAMES_DIR = os.path.join(DATA_DIR, "frames")

THUMB_SIZE = (640, 360)


def extract_frame(frame_offset: int, out_name: str) -> str:
    os.makedirs(FRAMES_DIR, exist_ok=True)
    cap = cv2.VideoCapture(RAW_VIDEO)
    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_offset)
    ok, frame = cap.read()
    cap.release()
    if not ok:
        raise RuntimeError(f"Could not read frame at offset {frame_offset} from {RAW_VIDEO}")
    resized = cv2.resize(frame, THUMB_SIZE)
    out_path = os.path.join(FRAMES_DIR, out_name)
    cv2.imwrite(out_path, resized, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return out_path


def extract_all(patrols):
    """For every real_video frame entry in the patrol list, extract + save a JPEG.
    Mutates each frame dict in place, adding `image_path` (absolute) and `image_file` (relative, for the web app)."""
    for patrol in patrols:
        for frame in patrol["frames"]:
            if frame.get("source") != "real_video":
                continue
            out_name = f"{patrol['patrol_id']}_{frame['frame_offset']}.jpg"
            path = extract_frame(frame["frame_offset"], out_name)
            frame["image_path"] = path
            frame["image_file"] = out_name
    return patrols
