import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

# Load FACE_MATCHER_TOKEN from parent Laravel .env if not explicitly set in cPanel Python App env vars.
if not os.getenv("FACE_MATCHER_TOKEN"):
    parent_env = BASE_DIR.parent / ".env"
    if parent_env.is_file():
        for line in parent_env.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line.startswith("FACE_MATCHER_TOKEN="):
                value = line.split("=", 1)[1].strip().strip("'\"")
                if value:
                    os.environ["FACE_MATCHER_TOKEN"] = value
                break

from a2wsgi import ASGIMiddleware
from face_matcher import app

application = ASGIMiddleware(app)
