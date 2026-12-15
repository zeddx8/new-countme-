# CountMe face matcher

This private Python service compares submitted face images using OpenCV Zoo's YuNet detector and SFace recognizer. The attendance flow also asks for a randomized center/left/right head-pose sequence and validates the observed landmarks server-side. It is called by Laravel only; do not expose port 8100 to public networks.

## Setup

1. Create a Python environment and install `requirements.txt`.
2. Set `FACE_MATCHER_URL=http://127.0.0.1:8100` and a long random `FACE_MATCHER_TOKEN` in `backend/.env`.
3. Run `.\download_models.ps1` to download the YuNet and SFace ONNX models from OpenCV Zoo.
4. On Windows local development, start the API with `.\start-local.ps1`. It reads the shared token from `backend/.env` and keeps the matcher bound to localhost. In other environments, inject the same token into the matcher process securely and run `uvicorn face_matcher:app --host 127.0.0.1 --port 8100`.
5. In Laravel, configure `FRONTEND_URL` and a real SMTP mailer.

The default cosine threshold (`0.363`) is the OpenCV SFace example threshold, not a production accuracy guarantee. Calibrate it using consented, representative data from the actual deployment environment and measure false accepts and false rejects before relying on it. The randomized pose sequence is an active challenge that makes a single static photo less likely to pass. It is not a certified presentation-attack detector: replayed video, manipulated camera feeds, and moved photographs may still pass. Keep lecturer review available and do not describe the flow as spoof-proof.

Laravel stores the student's reference image encrypted with `APP_KEY`; the face matcher does not retain submitted frames after processing. Upload handling may temporarily spool request data to disk, depending on server configuration. The default retention rule is to purge a reference when its student has no active course enrollments. Schedule Laravel's command runner (`php artisan schedule:run`) to run each minute so the daily purge runs. Authorized administrators can also delete a reference immediately; enrollment consent and student requests should be honored through the institution's support process. Deletion disables face verification and leaves lecturer review as the attendance fallback.

Students can request lecturer review when automated verification fails. The request is not visible to lecturers until the student confirms it through the email address on their student record. Confirmation links are random, single-use, and expire after 30 minutes. Approval creates a separately labeled `MANUAL` attendance record; denial or approval requires a reviewer note and is retained with the appeal. Ensure lecturers review only sessions assigned to them, and publish the institution's applicable biometric and attendance-record retention policy before deployment.

On public check-ins, CountMe logs a keyed hash of the browser's generated device identifier into attendance records and attempt logs for non-blocking forensic auditing. The raw identifier is never stored. The system avoids hard device lockouts, allowing students to check in from replacement phones or borrowed classmate devices without administrative gridlock, while relying on the dynamic QR code, Haversine geofence, and biometric liveness sequence to maintain attendance authenticity.

OpenCV Zoo's SFace model is Apache-2.0 licensed and the YuNet model is MIT licensed; review and retain their license notices if you redistribute the downloaded weights.
