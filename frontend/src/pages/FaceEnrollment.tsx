import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, Camera, CheckCircle, Loader2, ScanFace } from 'lucide-react';
import api from '../lib/api';

interface StudentSummary {
  name: string;
  index_number: string;
}

interface GuardianDetails {
  name: string;
  email: string;
  phone: string;
  relationship: string;
}

export default function FaceEnrollment() {
  const { token } = useParams<{ token: string }>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const centerYawRef = useRef<number | null>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [student, setStudent] = useState<StudentSummary | null>(null);
  const [livenessSteps, setLivenessSteps] = useState<string[]>([]);
  const [guardianDetailsRequired, setGuardianDetailsRequired] = useState(false);
  const [guardian, setGuardian] = useState<GuardianDetails>({
    name: '',
    email: '',
    phone: '',
    relationship: 'Parent',
  });
  const [loading, setLoading] = useState(true);
  const [cameraStarted, setCameraStarted] = useState(false);
  const [livenessImages, setLivenessImages] = useState<Blob[]>([]);
  const [scanConfirmed, setScanConfirmed] = useState(false);
  const [scanMessage, setScanMessage] = useState('Align your face in the circle.');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);
  const [guardianEmailSent, setGuardianEmailSent] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track: MediaStreamTrack) => track.stop());
    streamRef.current = null;
    setCameraStarted(false);
  };

  const captureVideoFrame = () => new Promise<Blob | null>((resolve) => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      resolve(null);
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      resolve(null);
      return;
    }

    const maxDim = Math.max(video.videoWidth, video.videoHeight);
    const scale = maxDim > 480 ? 480 / maxDim : 1;
    canvas.width = Math.max(160, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(160, Math.round(video.videoHeight * scale));
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(resolve, 'image/jpeg', 0.85);
  });

  useEffect(() => {
    const fetchEnrollment = async () => {
      try {
        const response = await api.get(`/public/face-enrollment/${token}`);
        setStudent(response.data.student);
        setLivenessSteps(response.data.liveness_steps);
        setGuardianDetailsRequired(response.data.guardian_details_required);
      } catch (requestError: any) {
        setError(requestError.response?.data?.message || 'This enrollment link is invalid or expired.');
      } finally {
        setLoading(false);
      }
    };
    if (token) fetchEnrollment();
  }, [token]);

  useEffect(() => {
    if (cameraStarted && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraStarted, step]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((track: MediaStreamTrack) => track.stop()), []);

  useEffect(() => {
    if (step !== 2 || !cameraStarted || !token || livenessImages.length >= 3) return;

    let cancelled = false;
    let timer: number | undefined;
    const poseIndex = livenessImages.length;
    const expectedPose = poseIndex === 0 ? 'center' : livenessSteps[poseIndex - 1];
    const instruction = expectedPose === 'center'
      ? 'Look straight at the camera.'
      : `Turn slightly toward the ${expectedPose} side of the screen.`;

    const scanFrame = async () => {
      const frame = await captureVideoFrame();
      if (cancelled) return;
      if (!frame) {
        setScanMessage('Camera is starting. Hold your device steady.');
        timer = window.setTimeout(scanFrame, 700);
        return;
      }

      const formData = new FormData();
      formData.append('frame', frame, `enrollment-scan-${poseIndex + 1}.jpg`);
      formData.append('step', String(poseIndex));
      if (poseIndex > 0 && centerYawRef.current !== null) {
        formData.append('center_yaw', String(centerYawRef.current));
      }

      try {
        const response = await api.post(`/public/face-enrollment/${token}/scan`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        if (cancelled) return;

        if (response.data.face_detected && response.data.pose_detected) {
          setScanConfirmed(true);
          setScanMessage('Face captured!');
          await new Promise((resolve) => window.setTimeout(resolve, 750));
          if (cancelled) return;

          if (poseIndex === 0) centerYawRef.current = response.data.yaw;
          setLivenessImages((images) => images.length === poseIndex ? [...images, frame] : images);
          if (poseIndex === 2) {
            stopCamera();
          } else {
            setScanConfirmed(false);
          }
          return;
        }

        setScanConfirmed(false);
        setScanMessage(response.data.face_detected
          ? instruction
          : response.data.reason || 'Place one clear face inside the circle.');
      } catch (requestError: any) {
        if (cancelled) return;
        const status = requestError.response?.status;
        if (status === 429) {
          setScanMessage('Please hold still while the scan catches up.');
          timer = window.setTimeout(scanFrame, 1200);
          return;
        }
        setError(requestError.response?.data?.message || 'Automatic face scanning failed. Please try again.');
        stopCamera();
        return;
      }

      timer = window.setTimeout(scanFrame, 1100);
    };

    timer = window.setTimeout(scanFrame, 300);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [step, cameraStarted, livenessImages.length, livenessSteps, token]);

  const startCamera = async () => {
    setError(null);
    if (!consent) {
      setError('Please agree to the face-data notice before starting the scan.');
      return;
    }
    if (livenessImages.length === 0) centerYawRef.current = null;
    const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
    if (!window.isSecureContext && !isLocalhost) {
      setError('Camera access requires a secure HTTPS link. Open this page using your department’s HTTPS address.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser does not support camera access. Open the link in an up-to-date browser.');
      return;
    }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });
      setScanMessage('Look straight at the camera.');
      setScanConfirmed(false);
      setCameraStarted(true);
    } catch (cameraError) {
      const errorName = cameraError instanceof DOMException ? cameraError.name : '';
      if (errorName === 'NotAllowedError' || errorName === 'SecurityError') {
        setError('Camera permission was blocked. Allow camera access for this site in your browser settings, then try again.');
      } else if (errorName === 'NotFoundError' || errorName === 'OverconstrainedError') {
        setError('No usable camera was found on this device.');
      } else if (errorName === 'NotReadableError') {
        setError('The camera is already in use by another app. Close that app and try again.');
      } else {
        setError('The camera could not be started. Check browser permission and make sure no other app is using it.');
      }
    }
  };

  const handleContinueToVerify = async () => {
    setError(null);

    if (guardianDetailsRequired) {
      const trimmedName = guardian.name.trim();
      const trimmedEmail = guardian.email.trim();
      if (!trimmedName) {
        setError('Please enter the parent or guardian full name.');
        return;
      }
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setError('Please enter a valid parent or guardian email address.');
        return;
      }
      if (!/^[0-9]{9,15}$/.test(guardian.phone)) {
        setError('Please enter a valid mobile phone number (9 to 15 digits).');
        return;
      }
    }

    if (!consent) {
      setError('Please check the consent box to proceed to camera verification.');
      return;
    }

    setStep(2);
    await startCamera();
  };

  const handleBackToStepOne = () => {
    stopCamera();
    setLivenessImages([]);
    centerYawRef.current = null;
    setScanConfirmed(false);
    setError(null);
    setStep(1);
  };

  const submitFace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === 1) {
      await handleContinueToVerify();
      return;
    }

    if (!token || livenessImages.length !== 3 || !consent) return;
    setSubmitting(true);
    setError(null);
    const formData = new FormData();
    livenessImages.forEach((image, index) => {
      formData.append('liveness_images[]', image, `enrollment-liveness-${index + 1}.jpg`);
    });
    formData.append('consent', '1');
    if (guardianDetailsRequired) {
      formData.append('guardian[name]', guardian.name.trim());
      formData.append('guardian[email]', guardian.email.trim());
      formData.append('guardian[phone]', guardian.phone);
      formData.append('guardian[relationship]', guardian.relationship);
    }
    try {
      const response = await api.post(`/public/face-enrollment/${token}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setComplete(true);
      setGuardianEmailSent(response.data.guardian_verification_email_sent);
      setLivenessImages([]);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to enroll your face. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const currentPose = livenessImages.length === 0
    ? 'center'
    : (livenessSteps[livenessImages.length - 1] ?? 'right');

  const getGuideDetails = () => {
    if (currentPose === 'center') {
      return {
        title: 'Look straight at the camera',
        subtitle: 'Position your face inside the circle and hold steady.',
        icon: <ScanFace size={22} />,
      };
    }
    const upperDirection = currentPose.toUpperCase();
    return {
      title: `Turn your head ${upperDirection}`,
      subtitle: `Slowly turn toward the ${currentPose} side of the screen until captured.`,
      icon: currentPose === 'left' ? <ArrowLeft size={24} /> : <ArrowRight size={24} />,
    };
  };

  const guide = getGuideDetails();

  return (
    <main style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '1rem', background: 'var(--bg-primary)' }}>
      <section className="card" style={{ maxWidth: '480px', width: '100%', padding: '2rem' }}>
        <h1 style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: '0.5rem' }}>CountMe face enrollment</h1>
        {loading ? (
          <Loader2 className="animate-spin" />
        ) : complete ? (
          <div role="status" style={{ textAlign: 'center', padding: '2rem 0' }}>
            <CheckCircle size={48} color="var(--success-color)" style={{ marginBottom: '1rem' }} />
            <h2 style={{ marginBottom: '0.5rem' }}>Face enrolled</h2>
            <p style={{ color: 'var(--text-secondary)' }}>You can now use face verification when recording attendance.</p>
            {guardianEmailSent === true && (
              <p style={{ color: 'var(--success-color)', marginTop: '0.75rem' }}>A parent verification code has been sent to the guardian’s email address.</p>
            )}
            {guardianEmailSent === false && (
              <p style={{ color: 'var(--warning-color)', marginTop: '0.75rem' }}>
                Guardian details are saved, but the verification email could not be sent. The parent can request a new code from the parent activation page.
              </p>
            )}
          </div>
        ) : student ? (
          <form onSubmit={submitFace}>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Enrolling <strong>{student.name}</strong> ({student.index_number})
            </p>

            <div className="enrollment-steps" aria-label="Enrollment progress">
              <div className={`enrollment-step-pill ${step === 1 ? 'active' : 'done'}`}>
                {step > 1 ? <CheckCircle size={15} /> : <span>1.</span>}
                <span>{guardianDetailsRequired ? 'Parent Details' : 'Consent Notice'}</span>
              </div>
              <div className={`enrollment-step-pill ${step === 2 ? 'active' : ''}`}>
                <span>2.</span>
                <span>Face Verification</span>
              </div>
            </div>

            {step === 1 ? (
              <>
                {guardianDetailsRequired && (
                  <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', padding: '1rem', borderRadius: '10px', marginBottom: '1rem' }}>
                    <h2 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '0.35rem' }}>Parent or guardian contact</h2>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginBottom: '0.9rem' }}>
                      Enter contact details for the parent or guardian who should receive attendance updates. They must verify their email before accessing this student’s records.
                    </p>
                    <label className="input-label">Full name</label>
                    <input
                      className="input-field"
                      required
                      maxLength={255}
                      value={guardian.name}
                      onChange={(event) => setGuardian({ ...guardian, name: event.target.value })}
                      style={{ marginBottom: '0.75rem' }}
                    />
                    <label className="input-label">Email address</label>
                    <input
                      type="email"
                      className="input-field"
                      required
                      maxLength={255}
                      value={guardian.email}
                      onChange={(event) => setGuardian({ ...guardian, email: event.target.value })}
                      style={{ marginBottom: '0.75rem' }}
                    />
                    <label className="input-label">Mobile phone</label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      className="input-field"
                      required
                      maxLength={15}
                      pattern="[0-9]{9,15}"
                      value={guardian.phone}
                      onChange={(event) => setGuardian({ ...guardian, phone: event.target.value.replace(/\D/g, '').slice(0, 15) })}
                      placeholder="Digits only, e.g. 0554024046"
                      style={{ marginBottom: '0.75rem' }}
                    />
                    <label className="input-label">Relationship</label>
                    <select
                      className="input-field"
                      required
                      value={guardian.relationship}
                      onChange={(event) => setGuardian({ ...guardian, relationship: event.target.value })}
                      style={{ appearance: 'auto' }}
                    >
                      <option>Parent</option>
                      <option>Mother</option>
                      <option>Father</option>
                      <option>Guardian</option>
                      <option>Other</option>
                    </select>
                  </div>
                )}

                <div style={{ background: '#FFF7E6', border: '1px solid #F2A900', color: '#713F12', padding: '1rem', borderRadius: '10px', fontSize: '0.85rem', marginBottom: '1rem' }}>
                  Your center face image is encrypted and used to verify attendance in your courses. It is scheduled for deletion when you no longer have active course enrollments; your department administrator can remove it sooner. The two head-turn images are checked during enrollment and are not stored.
                </div>

                <label className="face-enrollment-consent">
                  <input type="checkbox" checked={consent} required onChange={(event) => setConsent(event.target.checked)} />
                  <span>I agree to CountMe securely storing my center face image for attendance verification under the retention policy above.</span>
                </label>

                <button
                  className="btn btn-primary"
                  type="submit"
                  style={{ width: '100%', height: '48px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
                >
                  <span>Continue to Verify</span>
                  <ArrowRight size={18} />
                </button>
              </>
            ) : (
              <>
                <div style={{ marginBottom: '0.85rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleBackToStepOne}
                    disabled={submitting}
                    style={{ padding: '0.4rem 0.75rem', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <ArrowLeft size={15} />
                    <span>{guardianDetailsRequired ? 'Back to parent details' : 'Back to notice'}</span>
                  </button>
                </div>

                {livenessImages.length < 3 && (
                  <div className="face-direction-guide" role="region" aria-label="Capture directions">
                    <div className="face-direction-guide-icon">
                      {guide.icon}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#0369A1', marginBottom: '0.15rem' }}>
                        Capture {livenessImages.length + 1} of 3
                      </p>
                      <h2 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: '0.15rem' }}>
                        {guide.title}
                      </h2>
                      <p style={{ fontSize: '0.8rem', color: '#334155', lineHeight: 1.35 }}>
                        {guide.subtitle}
                      </p>
                    </div>
                  </div>
                )}

                {cameraStarted ? (
                  <>
                    <div className={`face-scan-frame${scanConfirmed ? ' confirmed' : ''}`}>
                      <video ref={videoRef} autoPlay playsInline muted className="face-scan-video" />
                      {!scanConfirmed && currentPose === 'left' && (
                        <span className="face-scan-rim-cue left" aria-hidden="true">
                          <ArrowLeft size={22} />
                        </span>
                      )}
                      {!scanConfirmed && currentPose === 'right' && (
                        <span className="face-scan-rim-cue right" aria-hidden="true">
                          <ArrowRight size={22} />
                        </span>
                      )}
                      {scanConfirmed && (
                        <span className="face-scan-confirmation" aria-label="Face scan successful">
                          <CheckCircle size={42} />
                        </span>
                      )}
                    </div>
                    <p className="face-scan-message" role="status" aria-live="polite">
                      {scanMessage}
                    </p>
                    <div className="face-scan-progress" aria-label="Enrollment scan progress">
                      {['Center', ...livenessSteps].map((pose, index) => (
                        <span key={`${pose}-${index}`} className={index < livenessImages.length ? 'complete' : index === livenessImages.length ? 'current' : ''}>
                          {index < livenessImages.length ? <CheckCircle size={16} /> : index + 1}
                          {pose === 'Center' ? 'Center' : `Turn ${pose}`}
                        </span>
                      ))}
                    </div>
                  </>
                ) : livenessImages.length === 3 ? (
                  <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
                    <CheckCircle size={40} color="var(--success-color)" style={{ marginBottom: '0.5rem' }} />
                    <p style={{ fontWeight: 700, marginBottom: '0.25rem' }}>All 3 face poses captured</p>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                      Only the center image is kept as your encrypted attendance reference.
                    </p>
                  </div>
                ) : (
                  <button
                    className="btn btn-primary"
                    type="button"
                    onClick={() => { setLivenessImages([]); centerYawRef.current = null; void startCamera(); }}
                    style={{ width: '100%', height: '48px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
                  >
                    <Camera size={18} />
                    <span>{livenessImages.length > 0 ? 'Restart face capture' : 'Start camera verification'}</span>
                  </button>
                )}

                {livenessImages.length === 3 && (
                  <div style={{ marginTop: '1rem' }}>
                    <button className="btn btn-primary" type="submit" disabled={!consent || submitting} style={{ width: '100%', height: '48px' }}>
                      {submitting ? <><Loader2 size={18} className="animate-spin" /> Enrolling...</> : 'Confirm and enroll face'}
                    </button>
                    <button
                      className="btn btn-secondary"
                      type="button"
                      onClick={() => { setLivenessImages([]); centerYawRef.current = null; void startCamera(); }}
                      disabled={submitting}
                      style={{ width: '100%', marginTop: '0.75rem', height: '44px' }}
                    >
                      Retry face capture
                    </button>
                  </div>
                )}
              </>
            )}
          </form>
        ) : null}
        {error && (
          <div role="alert" style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--error-color)', padding: '0.9rem', borderRadius: '10px', marginTop: '1rem', display: 'flex', gap: '0.6rem', fontSize: '0.85rem' }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} /> {error}
          </div>
        )}
        <canvas ref={canvasRef} style={{ display: 'none' }} />
      </section>
    </main>
  );
}
