import hmac
import os
import threading
from functools import lru_cache
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")

import cv2
import numpy as np
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

cv2.setNumThreads(1)

BASE_DIR = Path(__file__).resolve().parent
DETECTOR_MODEL = Path(os.getenv("FACE_DETECTOR_MODEL", BASE_DIR / "models/face_detection_yunet_2023mar.onnx"))
RECOGNIZER_MODEL = Path(os.getenv("FACE_RECOGNIZER_MODEL", BASE_DIR / "models/face_recognition_sface_2021dec.onnx"))
MATCH_THRESHOLD = float(os.getenv("FACE_MATCH_THRESHOLD", "0.363"))
API_TOKEN = os.getenv("FACE_MATCHER_TOKEN", "")
MAX_IMAGE_BYTES = 5 * 1024 * 1024

app = FastAPI(title="CountMe Self-Hosted Face Matcher", docs_url=None, redoc_url=None)
bearer = HTTPBearer(auto_error=False)
detector_lock = threading.Lock()


class FaceImageError(ValueError):
    pass


def require_service_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> None:
    if not API_TOKEN:
        raise HTTPException(status_code=503, detail="Face matcher is not configured.")
    if not credentials or not hmac.compare_digest(credentials.credentials, API_TOKEN):
        raise HTTPException(status_code=401, detail="Invalid service credentials.")


@lru_cache(maxsize=1)
def models():
    if not DETECTOR_MODEL.is_file() or not RECOGNIZER_MODEL.is_file():
        raise HTTPException(status_code=503, detail="Face matcher models are not installed.")
    detector = cv2.FaceDetectorYN.create(
        str(DETECTOR_MODEL),
        "",
        (320, 320),
        score_threshold=0.9,
        nms_threshold=0.3,
        top_k=5000,
    )
    recognizer = cv2.FaceRecognizerSF.create(str(RECOGNIZER_MODEL), "")
    return detector, recognizer


async def read_image(upload: UploadFile) -> bytes:
    if upload.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(status_code=415, detail="Upload a JPEG, PNG, or WebP image.")
    content = await upload.read(MAX_IMAGE_BYTES + 1)
    if not content or len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be between 1 byte and 5 MB.")
    return content


def face_embedding(content: bytes) -> np.ndarray:
    feature, _ = face_observation(content)
    return feature


def face_observation(content: bytes) -> tuple[np.ndarray, float]:
    encoded = np.frombuffer(content, dtype=np.uint8)
    image = cv2.imdecode(encoded, cv2.IMREAD_COLOR)
    if image is None or min(image.shape[:2]) < 160:
        raise FaceImageError("Use a clear image at least 160 pixels wide and tall.")

    max_dim = max(image.shape[:2])
    if max_dim > 480:
        scale = 480.0 / max_dim
        new_w = max(160, int(round(image.shape[1] * scale)))
        new_h = max(160, int(round(image.shape[0] * scale)))
        image = cv2.resize(image, (new_w, new_h), interpolation=cv2.INTER_AREA)

    detector, recognizer = models()
    with detector_lock:
        detector.setInputSize((image.shape[1], image.shape[0]))
        _, faces = detector.detect(image)
    if faces is None or len(faces) != 1:
        raise FaceImageError("The image must show exactly one clearly visible face.")

    face = faces[0]
    right_eye = face[4:6]
    left_eye = face[6:8]
    nose = face[8:10]
    eye_distance = float(np.linalg.norm(right_eye - left_eye))
    if not np.isfinite(eye_distance) or eye_distance < 1:
        raise FaceImageError("The face pose could not be measured. Please capture again.")
    eye_center_x = float((right_eye[0] + left_eye[0]) / 2)
    yaw = float((nose[0] - eye_center_x) / eye_distance)

    aligned_face = recognizer.alignCrop(image, faces[0])
    feature = recognizer.feature(aligned_face).flatten().astype(np.float32)
    norm = float(np.linalg.norm(feature))
    if not np.isfinite(norm) or norm == 0:
        raise FaceImageError("The face image could not be processed. Please capture it again.")
    return feature / norm, yaw


def check_pose_sequence(center_yaw: float, first_yaw: float, second_yaw: float, first_turn: str, second_turn: str) -> bool:
    if {first_turn, second_turn} != {"left", "right"}:
        return False

    left_yaw, right_yaw = (first_yaw, second_yaw) if first_turn == "left" else (second_yaw, first_yaw)
    return (
        abs(center_yaw) <= 0.25
        and left_yaw <= center_yaw - 0.12
        and right_yaw >= center_yaw + 0.12
        and right_yaw - left_yaw >= 0.3
    )


def pose_matches(yaw: float, expected_pose: str, center_yaw: float | None = None) -> bool:
    if expected_pose == "center":
        return abs(yaw) <= 0.25
    if expected_pose == "left":
        return center_yaw is not None and yaw <= center_yaw - 0.16
    if expected_pose == "right":
        return center_yaw is not None and yaw >= center_yaw + 0.16
    return False


def frames_match_identity(center: np.ndarray, first_turn: np.ndarray, second_turn: np.ndarray) -> bool:
    return (
        float(np.dot(center, first_turn)) >= MATCH_THRESHOLD
        and float(np.dot(center, second_turn)) >= MATCH_THRESHOLD
    )


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/validate", dependencies=[Depends(require_service_token)])
async def validate_face(face_image: UploadFile = File(...)):
    content = await read_image(face_image)
    try:
        face_embedding(content)
    except FaceImageError as error:
        return {"face_detected": False, "reason": str(error)}
    except HTTPException:
        raise
    except cv2.error as error:
        raise HTTPException(status_code=503, detail="Face model could not process the image.") from error
    return {"face_detected": True}


@app.post("/inspect-frame", dependencies=[Depends(require_service_token)])
async def inspect_frame(
    face_image: UploadFile = File(...),
    expected_pose: str = Form(...),
    center_yaw: float | None = Form(None),
):
    if expected_pose not in {"center", "left", "right"}:
        raise HTTPException(status_code=422, detail="A valid face pose is required.")
    if center_yaw is not None and not -2 <= center_yaw <= 2:
        raise HTTPException(status_code=422, detail="A valid center pose is required.")
    if expected_pose != "center" and center_yaw is None:
        raise HTTPException(status_code=422, detail="The center pose must be scanned first.")

    content = await read_image(face_image)
    try:
        _, yaw = face_observation(content)
    except FaceImageError as error:
        return {"face_detected": False, "pose_detected": False, "reason": str(error)}
    except HTTPException:
        raise
    except cv2.error as error:
        raise HTTPException(status_code=503, detail="Face model could not process the image.") from error

    pose_detected = pose_matches(yaw, expected_pose, center_yaw)
    return {
        "face_detected": True,
        "pose_detected": pose_detected,
        "yaw": yaw,
        "reason": None if pose_detected else f"Move your face to the {expected_pose} pose.",
    }


@app.post("/validate-liveness", dependencies=[Depends(require_service_token)])
async def validate_liveness(
    center_image: UploadFile = File(...),
    first_turn_image: UploadFile = File(...),
    second_turn_image: UploadFile = File(...),
    first_turn: str = Form(...),
    second_turn: str = Form(...),
):
    if {first_turn, second_turn} != {"left", "right"}:
        raise HTTPException(status_code=422, detail="A valid left/right turn sequence is required.")

    image_contents = [
        await read_image(center_image),
        await read_image(first_turn_image),
        await read_image(second_turn_image),
    ]
    try:
        center, center_yaw = face_observation(image_contents[0])
        first_feature, first_yaw = face_observation(image_contents[1])
        second_feature, second_yaw = face_observation(image_contents[2])
    except FaceImageError as error:
        return {
            "face_detected": False,
            "liveness_passed": False,
            "reason": str(error),
        }
    except HTTPException:
        raise
    except cv2.error as error:
        raise HTTPException(status_code=503, detail="Face model could not process the images.") from error

    liveness_passed = (
        check_pose_sequence(center_yaw, first_yaw, second_yaw, first_turn, second_turn)
        and frames_match_identity(center, first_feature, second_feature)
    )
    return {
        "face_detected": True,
        "liveness_passed": liveness_passed,
        "reason": None if liveness_passed else "Complete the requested head-turn sequence while keeping the same face in view.",
    }


@app.post("/match", dependencies=[Depends(require_service_token)])
async def match_faces(
    reference_image: UploadFile = File(...),
    probe_image: UploadFile = File(...),
):
    reference_bytes = await read_image(reference_image)
    probe_bytes = await read_image(probe_image)
    try:
        reference = face_embedding(reference_bytes)
        probe = face_embedding(probe_bytes)
    except FaceImageError as error:
        return {"face_detected": False, "verified": False, "reason": str(error)}
    except HTTPException:
        raise
    except cv2.error as error:
        raise HTTPException(status_code=503, detail="Face model could not process the images.") from error

    similarity = float(np.dot(reference, probe))
    return {
        "face_detected": True,
        "verified": similarity >= MATCH_THRESHOLD,
        "similarity": similarity,
        "reason": None if similarity >= MATCH_THRESHOLD else "The captured face did not match the enrolled face.",
    }


@app.post("/match-liveness", dependencies=[Depends(require_service_token)])
async def match_faces_with_liveness(
    reference_image: UploadFile = File(...),
    center_image: UploadFile = File(...),
    first_turn_image: UploadFile = File(...),
    second_turn_image: UploadFile = File(...),
    first_turn: str = Form(...),
    second_turn: str = Form(...),
):
    if {first_turn, second_turn} != {"left", "right"}:
        raise HTTPException(status_code=422, detail="A valid left/right turn sequence is required.")

    image_contents = [
        await read_image(reference_image),
        await read_image(center_image),
        await read_image(first_turn_image),
        await read_image(second_turn_image),
    ]
    try:
        reference = face_embedding(image_contents[0])
        center, center_yaw = face_observation(image_contents[1])
        first_feature, first_yaw = face_observation(image_contents[2])
        second_feature, second_yaw = face_observation(image_contents[3])
    except FaceImageError as error:
        return {
            "face_detected": False,
            "liveness_passed": False,
            "verified": False,
            "reason": str(error),
        }
    except HTTPException:
        raise
    except cv2.error as error:
        raise HTTPException(status_code=503, detail="Face model could not process the images.") from error

    liveness_passed = check_pose_sequence(center_yaw, first_yaw, second_yaw, first_turn, second_turn)
    similarity = float(np.dot(reference, center))
    same_person_throughout = frames_match_identity(center, first_feature, second_feature)
    verified = liveness_passed and same_person_throughout and similarity >= MATCH_THRESHOLD
    if not liveness_passed:
        reason = "The requested head-turn sequence was not detected. Please try again."
    elif not same_person_throughout:
        reason = "The same face must remain in view throughout the liveness check."
    elif similarity < MATCH_THRESHOLD:
        reason = "The captured face did not match the enrolled face."
    else:
        reason = None

    return {
        "face_detected": True,
        "liveness_passed": liveness_passed,
        "same_person_throughout": same_person_throughout,
        "verified": verified,
        "similarity": similarity,
        "reason": reason,
    }
