import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, Camera, CheckCircle, Loader2, MapPin, Navigation, RefreshCw, User } from 'lucide-react';
import api from '../lib/api';

interface VerifiedIdentity {
  student: {
    name: string;
    index_number: string;
  };
  session: {
    course_id: string;
    course_code: string;
    course_name: string;
    lecturer_name: string;
  };
}

interface CachedPosition {
  latitude: number;
  longitude: number;
  accuracy: number;
  capturedAt: number;
}

const LAST_STUDENT_ID_KEY = 'countme_last_student_id';

const getDeviceId = () => {
  let deviceId = localStorage.getItem('countme_device_id');
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem('countme_device_id', deviceId);
  }
  return deviceId;
};

export default function PublicCheckIn() {
  const { token } = useParams<{ token: string }>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cachedPositionRef = useRef<CachedPosition | null>(null);

  const [loading, setLoading] = useState(true);
  const [qrValid, setQrValid] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [livenessSteps, setLivenessSteps] = useState<string[]>([]);
  const [requireLocation, setRequireLocation] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [studentNumber, setStudentNumber] = useState(() => localStorage.getItem(LAST_STUDENT_ID_KEY) || '');
  const [cameraStarted, setCameraStarted] = useState(false);
  const [livenessImages, setLivenessImages] = useState<Blob[]>([]);
  const [identity, setIdentity] = useState<VerifiedIdentity | null>(null);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isCapturingFrame, setIsCapturingFrame] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [recordedAt, setRecordedAt] = useState<string | null>(null);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'acquiring' | 'ready' | 'denied'>('idle');
  const [appealReason, setAppealReason] = useState('');
  const [appealSubmitted, setAppealSubmitted] = useState(false);
  const [appealMessage, setAppealMessage] = useState('');
  const [isSubmittingAppeal, setIsSubmittingAppeal] = useState(false);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track: MediaStreamTrack) => track.stop());
    streamRef.current = null;
    setCameraStarted(false);
  };

  const prefetchLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoStatus('denied');
      return;
    }
    setGeoStatus('acquiring');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        cachedPositionRef.current = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          capturedAt: Date.now(),
        };
        setGeoStatus('ready');
      },
      () => {
        setGeoStatus('denied');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  }, []);

  useEffect(() => {
    const fetchSession = async () => {
      try {
        const response = await api.post('/public/check-in-challenge', { qr_signature: token });
        setChallengeToken(response.data.challenge_token);
        setLivenessSteps(response.data.liveness_steps);
        if (typeof response.data.require_location === 'boolean') {
          setRequireLocation(response.data.require_location);
        }
        setQrValid(true);
        prefetchLocation();
      } catch (requestError: any) {
        setError(requestError.response?.data?.message || 'Invalid or expired QR code.');
      } finally {
        setLoading(false);
      }
    };
    if (token) fetchSession();
  }, [token, prefetchLocation]);

  useEffect(() => {
    if (cameraStarted && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraStarted]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((track: MediaStreamTrack) => track.stop()), []);

  const handleStudentIdChange = (value: string) => {
    setStudentNumber(value);
    const trimmed = value.trim();
    if (trimmed) {
      localStorage.setItem(LAST_STUDENT_ID_KEY, trimmed);
    } else {
      localStorage.removeItem(LAST_STUDENT_ID_KEY);
    }
  };

  const startCamera = async () => {
    const trimmedId = studentNumber.trim();
    if (!trimmedId) {
      setError('Enter your student ID first.');
      return;
    }
    localStorage.setItem(LAST_STUDENT_ID_KEY, trimmedId);
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not available. Please ask your lecturer to verify you in person.');
      return;
    }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });
      setCameraStarted(true);
      if (geoStatus === 'idle') {
        prefetchLocation();
      }
    } catch {
      setError('Camera access was denied or unavailable. Please ask your lecturer to verify you in person.');
    }
  };

  const verifyFaceWithImages = async (imagesToVerify: Blob[]) => {
    if (!challengeToken || imagesToVerify.length !== 3 || !studentNumber.trim()) return;
    setIsVerifying(true);
    setError(null);
    const formData = new FormData();
    formData.append('challenge_token', challengeToken);
    formData.append('index_number', studentNumber.trim());
    imagesToVerify.forEach((image, index) => {
      formData.append('liveness_images[]', image, `liveness-${index + 1}.jpg`);
    });
    try {
      const response = await api.post('/public/verify-face', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setIdentity(response.data);
      setVerificationToken(response.data.verification_token);
      if (typeof response.data.session?.require_location === 'boolean') {
        setRequireLocation(response.data.session.require_location);
      }
      setLivenessImages([]);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Face verification failed. Retake the photo or ask your lecturer to verify you.');
    } finally {
      setIsVerifying(false);
    }
  };

  const captureLivenessFrame = () => {
    if (isVerifying || isCapturingFrame || livenessImages.length >= 3) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setError('The camera is not ready yet. Please try again.');
      return;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      setError('Unable to capture an image from the camera.');
      return;
    }
    setIsCapturingFrame(true);
    const maxDim = Math.max(video.videoWidth, video.videoHeight);
    const scale = maxDim > 480 ? 480 / maxDim : 1;
    canvas.width = Math.max(160, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(160, Math.round(video.videoHeight * scale));
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((photo) => {
      setIsCapturingFrame(false);
      if (!photo) {
        setError('Unable to capture an image from the camera.');
        return;
      }
      const nextImages = [...livenessImages, photo];
      setLivenessImages(nextImages);
      setError(null);
      if (nextImages.length === 3) {
        stopCamera();
        void verifyFaceWithImages(nextImages);
      }
    }, 'image/jpeg', 0.85);
  };

  const resetLiveness = () => {
    setLivenessImages([]);
    setError(null);
    startCamera();
  };

  const submitAppeal = async () => {
    if (!challengeToken || !studentNumber.trim() || !appealReason.trim()) return;
    setIsSubmittingAppeal(true);
    try {
      const response = await api.post('/public/attendance-appeals', {
        challenge_token: challengeToken,
        index_number: studentNumber.trim(),
        reason: appealReason.trim(),
      });
      setAppealSubmitted(true);
      setAppealMessage(response.data.message);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to send your attendance appeal.');
    } finally {
      setIsSubmittingAppeal(false);
    }
  };

  const getFreshLocation = async (): Promise<CachedPosition> => {
    const cached = cachedPositionRef.current;
    if (cached && Date.now() - cached.capturedAt < 60_000) {
      return cached;
    }
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      });
    });
    const fresh: CachedPosition = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy,
      capturedAt: Date.now(),
    };
    cachedPositionRef.current = fresh;
    setGeoStatus('ready');
    return fresh;
  };

  const recordAttendance = async () => {
    if (!identity || !verificationToken || !challengeToken) return;
    setError(null);
    setIsSubmitting(true);

    let coords: CachedPosition | null = null;
    if (requireLocation) {
      if (!navigator.geolocation) {
        setError('Geolocation is required for this session but is not supported by your browser. Please ask your lecturer to verify you in person.');
        setIsSubmitting(false);
        return;
      }
      try {
        coords = await getFreshLocation();
      } catch {
        setGeoStatus('denied');
        setError('Location access denied or timed out. Enable GPS in your phone settings and try again.');
        setIsSubmitting(false);
        return;
      }
    } else {
      if (navigator.geolocation) {
        try {
          coords = await getFreshLocation();
        } catch {
          coords = null;
        }
      }
    }

    try {
      await api.post('/public/check-in', {
        challenge_token: challengeToken,
        index_number: identity.student.index_number,
        face_verification_token: verificationToken,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        accuracy: coords?.accuracy ?? null,
        device_identifier: getDeviceId(),
      });
      setRecordedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setSuccess(true);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to record attendance. Please ask your lecturer to verify you in person.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-primary)' }}>
        <Loader2 size={40} className="animate-spin" color="var(--primary-color)" />
      </div>
    );
  }

  if (success) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-primary)', padding: '1rem' }}>
        <div className="card animate-scale-in" style={{ maxWidth: '420px', width: '100%', textAlign: 'center', padding: '2.5rem 2rem' }}>
          <CheckCircle size={48} color="var(--success-color)" style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.5rem' }}>Attendance recorded</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
            Your attendance for {identity?.session.course_code} has been verified and saved.
          </p>
          {identity && (
            <div style={{ textAlign: 'left', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '1rem', fontSize: '0.875rem', display: 'grid', gap: '0.4rem' }}>
              <div><strong>Student:</strong> {identity.student.name} ({identity.student.index_number})</div>
              <div><strong>Course:</strong> {identity.session.course_code} — {identity.session.course_name}</div>
              <div><strong>Lecturer:</strong> {identity.session.lecturer_name}</div>
              {recordedAt && <div><strong>Check-in time:</strong> {recordedAt}</div>}
            </div>
          )}
        </div>
      </div>
    );
  }

  const stepLabels = [
    '1. Straight',
    `2. ${livenessSteps[0] === 'right' ? 'Right →' : '← Left'}`,
    `3. ${livenessSteps[1] === 'right' ? 'Right →' : '← Left'}`,
  ];

  return (
    <div style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-primary)', padding: '1rem', position: 'relative', overflow: 'hidden' }}>
      <div className="card animate-fade-in" style={{ maxWidth: '480px', width: '100%', padding: '2.25rem', position: 'relative', zIndex: 1, boxShadow: '0 20px 40px rgba(0,0,0,0.08)' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div style={{ display: 'inline-flex', justifyContent: 'center', alignItems: 'center', width: '56px', height: '56px', borderRadius: '16px', background: 'var(--primary-color)', color: 'white', marginBottom: '1rem' }}>
            <MapPin size={28} />
          </div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '0.5rem' }}>Face-verified check-in</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
            {qrValid ? 'Enter your student ID and verify your face to continue.' : 'This attendance QR code is not valid.'}
          </p>

          {qrValid && (
            !requireLocation ? (
              <div style={{ marginTop: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.3rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 600, backgroundColor: '#F3F4F6', color: '#4B5563' }}>
                <Navigation size={12} />
                <span>Location check optional</span>
              </div>
            ) : (
              <div style={{ marginTop: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.3rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 600, backgroundColor: geoStatus === 'ready' ? '#ECFDF5' : geoStatus === 'denied' ? '#FEF2F2' : '#EFF6FF', color: geoStatus === 'ready' ? '#047857' : geoStatus === 'denied' ? '#B91C1C' : '#1D4ED8' }}>
                <Navigation size={12} />
                {geoStatus === 'ready' && 'GPS location ready'}
                {geoStatus === 'acquiring' && 'Acquiring GPS location...'}
                {geoStatus === 'idle' && 'Location check pending'}
                {geoStatus === 'denied' && (
                  <>
                    <span>Location permission needed</span>
                    <button type="button" onClick={prefetchLocation} style={{ background: 'none', border: 'none', color: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', padding: 0, marginLeft: '0.2rem' }}>
                      Retry
                    </button>
                  </>
                )}
              </div>
            )
          )}
        </div>

        {error && !appealSubmitted && (
          <div role="alert" style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--error-color)', padding: '1rem', borderRadius: '12px', fontSize: '0.875rem', display: 'flex', alignItems: 'flex-start', gap: '0.75rem', marginBottom: '1rem' }}>
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{error}</span>
          </div>
        )}

        {qrValid && !identity && (
          <>
            {appealSubmitted ? (
              <div role="status" style={{ background: '#EFF6FF', color: '#1E40AF', padding: '1rem', borderRadius: '12px', marginBottom: '1rem' }}>
                {appealMessage}
              </div>
            ) : null}
            <label htmlFor="student-id" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
              Student ID
            </label>
            <div style={{ position: 'relative', marginBottom: '1rem' }}>
              <User size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
              <input
                id="student-id"
                className="input-field"
                value={studentNumber}
                onChange={(event) => handleStudentIdChange(event.target.value)}
                placeholder="Enter your student ID"
                autoComplete="username"
                required
                maxLength={255}
                disabled={isVerifying}
                style={{ paddingLeft: '2.5rem', height: '52px', fontSize: '1rem' }}
              />
            </div>

            {livenessSteps.length === 2 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginBottom: '1rem' }}>
                {stepLabels.map((label, idx) => {
                  const done = livenessImages.length > idx;
                  const active = cameraStarted && livenessImages.length === idx;
                  return (
                    <div
                      key={label}
                      style={{
                        padding: '0.45rem 0.5rem',
                        borderRadius: '8px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        textAlign: 'center',
                        border: active ? '1.5px solid var(--primary-color)' : '1px solid #E2E8F0',
                        backgroundColor: done ? '#ECFDF5' : active ? '#EFF6FF' : '#F8FAFC',
                        color: done ? '#047857' : active ? 'var(--primary-color)' : 'var(--text-secondary)',
                      }}
                    >
                      {done ? `✓ ${label}` : label}
                    </div>
                  );
                })}
              </div>
            )}

            {cameraStarted ? (
              <>
                <div className="face-scan-frame">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="face-scan-video"
                  />
                  {livenessImages.length > 0 && livenessSteps[livenessImages.length - 1] === 'left' && (
                    <span className="face-scan-rim-cue left" aria-hidden="true">
                      <ArrowLeft size={22} />
                    </span>
                  )}
                  {livenessImages.length > 0 && livenessSteps[livenessImages.length - 1] === 'right' && (
                    <span className="face-scan-rim-cue right" aria-hidden="true">
                      <ArrowRight size={22} />
                    </span>
                  )}
                </div>
                <p className="face-scan-message" role="status" aria-live="polite">
                  {livenessImages.length === 0
                    ? 'Look straight at the camera and capture a centered frame.'
                    : `Turn toward the ${livenessSteps[livenessImages.length - 1]} side of the screen and capture frame ${livenessImages.length + 1} of 3.`}
                </p>
                <button className="btn btn-primary" type="button" onClick={captureLivenessFrame} disabled={isCapturingFrame || isVerifying} style={{ width: '100%', height: '50px' }}>
                  Capture {livenessImages.length === 0 ? 'center' : `turn ${livenessImages.length}`} frame
                </button>
              </>
            ) : livenessImages.length === 3 ? (
              <>
                <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem', textAlign: 'center' }}>
                  {isVerifying
                    ? 'Verifying your face and liveness sequence...'
                    : 'Liveness sequence captured. Retry or submit verification.'}
                </p>
                <button className="btn btn-primary" type="button" onClick={() => verifyFaceWithImages(livenessImages)} disabled={isVerifying} style={{ width: '100%', height: '50px' }}>
                  {isVerifying ? <><Loader2 size={18} className="animate-spin" /> Checking face and liveness...</> : 'Verify face'}
                </button>
                <button className="btn btn-secondary" type="button" onClick={resetLiveness} disabled={isVerifying} style={{ width: '100%', marginTop: '0.75rem', height: '46px' }}>
                  <RefreshCw size={16} /> Retry liveness check
                </button>
              </>
            ) : livenessImages.length > 0 ? (
              <button className="btn btn-secondary" type="button" onClick={resetLiveness} style={{ width: '100%', height: '46px' }}>
                Restart liveness check
              </button>
            ) : (
              <button className="btn btn-primary" type="button" onClick={startCamera} disabled={!studentNumber.trim()} style={{ width: '100%', height: '50px' }}>
                <Camera size={19} /> Open camera
              </button>
            )}
            <p style={{ textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '1rem' }}>
              Follow the randomized head-turn prompt. If the check fails or the camera is unavailable, you may ask your lecturer to review your attendance.
            </p>
            {error && !appealSubmitted && studentNumber.trim() && (
              <div style={{ borderTop: '1px solid #E2E8F0', marginTop: '1rem', paddingTop: '1rem' }}>
                <label htmlFor="appeal-reason" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                  Request lecturer review
                </label>
                <textarea
                  id="appeal-reason"
                  className="input-field"
                  value={appealReason}
                  onChange={(event) => setAppealReason(event.target.value)}
                  maxLength={1000}
                  rows={3}
                  placeholder="Explain why you could not complete face verification."
                  style={{ width: '100%', resize: 'vertical' }}
                />
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={submitAppeal}
                  disabled={!appealReason.trim() || isSubmittingAppeal}
                  style={{ width: '100%', marginTop: '0.75rem', height: '46px' }}
                >
                  {isSubmittingAppeal ? 'Sending request...' : 'Send review request'}
                </button>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '0.5rem' }}>
                  This request does not record attendance. The assigned lecturer must review it.
                </p>
              </div>
            )}
          </>
        )}

        {identity && (
          <div>
            <div style={{ border: '1px solid #E2E8F0', borderRadius: '12px', padding: '1rem', marginBottom: '1rem' }}>
              <p style={{ fontWeight: 700, marginBottom: '0.75rem' }}>{identity.student.name} ({identity.student.index_number})</p>
              <p><strong>Course:</strong> {identity.session.course_name}</p>
              <p><strong>Course code:</strong> {identity.session.course_code}</p>
              <p style={{ overflowWrap: 'anywhere' }}><strong>Course ID:</strong> {identity.session.course_id}</p>
              <p><strong>Lecturer:</strong> {identity.session.lecturer_name}</p>
            </div>
            <button className="btn btn-primary" type="button" onClick={recordAttendance} disabled={isSubmitting} style={{ width: '100%', height: '52px', fontSize: '1rem' }}>
              {isSubmitting ? <><Loader2 size={18} className="animate-spin" /> Recording attendance...</> : 'Record attendance'}
            </button>
            <p style={{ textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.75rem' }}>
              Face verification is valid for two minutes and can be used once.
            </p>
          </div>
        )}
        <canvas ref={canvasRef} style={{ display: 'none' }} />
      </div>
    </div>
  );
}
