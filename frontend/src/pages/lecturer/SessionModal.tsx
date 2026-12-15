import { useState } from 'react';
import { AlertTriangle, MapPin, Maximize2, Minimize2, Minus, Play, RefreshCw, Users, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { ActiveSessionState, SessionConfig } from './types';

interface Props {
  activeSession: ActiveSessionState;
  isConfiguringSession: boolean;
  isMinimized: boolean;
  setIsMinimized: (v: boolean) => void;
  sessionConfig: SessionConfig;
  setSessionConfig: (c: SessionConfig) => void;
  gpsWarning: string | null;
  isLocating: boolean;
  isStartingSession: boolean;
  qrToken: string;
  countdown: number;
  livePresentCount: number | null;
  liveEnrolledCount: number | null;
  manualStudentId: string;
  setManualStudentId: (v: string) => void;
  manualAttendanceReason: string;
  setManualAttendanceReason: (v: string) => void;
  manualAttendanceMessage: string;
  isRecordingManualAttendance: boolean;
  onGetLocation: () => void;
  onLaunchQrCode: () => void;
  onCancelConfig: () => void;
  onEndSession: () => void;
  onRecordManualAttendance: () => void;
}

export default function SessionModal({
  activeSession,
  isConfiguringSession,
  isMinimized,
  setIsMinimized,
  sessionConfig,
  setSessionConfig,
  gpsWarning,
  isLocating,
  isStartingSession,
  qrToken,
  countdown,
  livePresentCount,
  liveEnrolledCount,
  manualStudentId,
  setManualStudentId,
  manualAttendanceReason,
  setManualAttendanceReason,
  manualAttendanceMessage,
  isRecordingManualAttendance,
  onGetLocation,
  onLaunchQrCode,
  onCancelConfig,
  onEndSession,
  onRecordManualAttendance,
}: Props) {
  const [projectorMode, setProjectorMode] = useState(false);

  if (isMinimized) {
    return (
      <div className="animate-fade-in" style={{
        position: 'fixed',
        bottom: '2rem',
        right: '2rem',
        backgroundColor: 'var(--surface-color)',
        borderRadius: 'var(--radius-lg)',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
        padding: '1.5rem',
        zIndex: 1000,
        border: '1px solid #E2E8F0',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '0.75rem',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: '1rem' }}>
          <span style={{ fontWeight: 700, fontSize: '1rem' }}>{activeSession.code} Live</span>
          <button
            onClick={() => setIsMinimized(false)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}
            title="Maximize"
          >
            <Maximize2 size={18} />
          </button>
        </div>

        <div style={{ padding: '0.5rem', backgroundColor: 'white', borderRadius: '12px' }}>
          <QRCodeSVG
            value={`${window.location.origin}/check-in/${qrToken}`}
            size={100}
            level="L"
            includeMargin={false}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontFamily: 'var(--font-data)' }}>
            <RefreshCw size={13} className="animate-spin" style={{ animationDuration: '3s' }} />
            <strong style={{ color: countdown <= 3 ? 'var(--error-color)' : 'var(--primary-color)' }}>{countdown}s</strong>
          </span>
          {livePresentCount !== null && (
            <span style={{ fontWeight: 700, color: 'var(--success-color)' }}>
              {livePresentCount}{liveEnrolledCount ? `/${liveEnrolledCount}` : ''} in
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`modal-overlay animate-fade-in${isConfiguringSession ? ' session-config-overlay' : ''}`}>
      <div
        className={`modal-content${isConfiguringSession ? ' session-config-modal' : ' session-live-modal'}`}
        style={projectorMode && !isConfiguringSession ? { maxWidth: '640px', textAlign: 'center' } : undefined}
      >
        <div style={{ position: 'absolute', top: '1.5rem', right: '1.5rem', display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          {!isConfiguringSession && (
            <>
              <button
                type="button"
                onClick={() => setProjectorMode((p) => !p)}
                className="btn btn-sm btn-secondary"
                title={projectorMode ? 'Exit projector view' : 'Expand QR for lecture hall projector'}
                style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem' }}
              >
                {projectorMode ? <><Minimize2 size={14} /> Standard View</> : <><Maximize2 size={14} /> Projector Mode</>}
              </button>
              <button
                onClick={() => setIsMinimized(true)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}
                title="Minimize"
              >
                <Minus size={24} />
              </button>
            </>
          )}
          {isConfiguringSession && (
            <button
              onClick={onCancelConfig}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}
            >
              <X size={24} />
            </button>
          )}
        </div>

        {isConfiguringSession ? (
          <>
            <div className="session-config-icon" style={{ display: 'inline-flex', padding: '1rem', backgroundColor: '#E0F2FE', color: 'var(--primary-color)', borderRadius: '50%', marginBottom: '1.5rem' }}>
              <MapPin size={32} />
            </div>
            <h2 className="session-config-title" style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.5rem', color: 'var(--primary-color)' }}>
              Set Lecture Location
            </h2>
            <p className="session-config-description" style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', fontSize: '0.875rem' }}>
              Verify location to set the geofence. Students outside this radius cannot sign in.
            </p>

            {gpsWarning && (
              <div role="status" style={{ backgroundColor: '#FEF3C7', border: '1px solid #FDE68A', color: '#92400E', padding: '0.75rem 1rem', borderRadius: '8px', fontSize: '0.8rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'flex-start', gap: '0.5rem', textAlign: 'left' }}>
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{gpsWarning}</span>
              </div>
            )}

            <div className="session-radius-field" style={{ textAlign: 'left', marginBottom: '1rem' }}>
              <label className="input-label">Geofence Radius</label>
              <select
                className="input-field"
                value={sessionConfig.radius}
                onChange={(e) => setSessionConfig({ ...sessionConfig, radius: parseInt(e.target.value, 10) })}
              >
                <option value="15">15 meters</option>
                <option value="50">50 meters</option>
                <option value="100">100 meters</option>
                {![15, 50, 100].includes(sessionConfig.radius) && (
                  <option value={sessionConfig.radius}>{sessionConfig.radius} meters (Custom)</option>
                )}
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '0.85rem 1rem', marginBottom: '1.25rem', borderRadius: 'var(--radius-md)', border: '1px solid #E2E8F0', backgroundColor: '#F8FAFC', gap: '1rem' }}>
              <div>
                <label htmlFor="session-require-location" style={{ fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer' }}>
                  Require Location Services
                </label>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.15rem 0 0' }}>
                  Students must enable GPS to check into this session.
                </p>
              </div>
              <input
                id="session-require-location"
                type="checkbox"
                checked={sessionConfig.requireLocation}
                onChange={(e) => setSessionConfig({ ...sessionConfig, requireLocation: e.target.checked })}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
            </div>

            <div className="session-location-card" style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 'var(--radius-md)', padding: '1.5rem', marginBottom: '2rem', textAlign: 'left' }}>
              <div className="session-coordinates" style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
                <div style={{ padding: '0.5rem', backgroundColor: 'white', borderRadius: 'var(--radius-sm)', border: '1px solid #E2E8F0' }}>
                  <MapPin size={20} color={sessionConfig.lat ? 'var(--success-color)' : 'var(--text-secondary)'} />
                </div>
                <div>
                  <p style={{ fontWeight: 600, fontSize: '0.875rem' }}>Lecturer Coordinates</p>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', fontFamily: 'var(--font-data)' }}>
                    {sessionConfig.lat ? `${sessionConfig.lat.toFixed(6)}, ${sessionConfig.lng.toFixed(6)}` : 'Location not acquired yet'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onGetLocation}
                className="btn btn-secondary"
                style={{ width: '100%' }}
                disabled={isLocating}
              >
                {isLocating ? <><RefreshCw size={15} className="animate-spin" /> Acquiring GPS...</> : 'Fetch Current Location'}
              </button>
            </div>

            <button
              onClick={onLaunchQrCode}
              className="btn btn-lg btn-primary session-config-submit"
              style={{ width: '100%' }}
              disabled={isStartingSession}
            >
              {isStartingSession ? (
                <><RefreshCw size={18} className="animate-spin" /> Generating Secure QR Code...</>
              ) : (
                <><Play size={18} /> Generate Secure QR Code</>
              )}
            </button>
          </>
        ) : (
          <>
            <div className="session-live-grid" style={projectorMode ? { gridTemplateColumns: '1fr', justifyItems: 'center' } : undefined}>
              <section className="session-live-qr-panel" style={projectorMode ? { width: '100%', alignItems: 'center' } : undefined}>
                <h2 className="session-live-title">
                  {activeSession.code} is Live
                </h2>
                <p className="session-live-description">
                  Students scan this to sign in.
                </p>
                <div className="session-live-qr">
                  <QRCodeSVG
                    value={`${window.location.origin}/check-in/${qrToken}`}
                    size={projectorMode ? 320 : 200}
                    level="Q"
                    includeMargin={true}
                    bgColor="#F8FAFC"
                    fgColor="var(--primary-color)"
                  />
                </div>
                <div className="session-live-status" style={projectorMode ? { justifyContent: 'center' } : undefined}>
                  <div>
                    <RefreshCw size={16} className="animate-spin" style={{ animationDuration: '3s' }} />
                    <span>
                      Rotates in <strong style={{ color: countdown <= 3 ? 'var(--error-color)' : 'var(--primary-color)' }}>{countdown}s</strong>
                    </span>
                  </div>
                  <div className="session-live-geofence">
                    <MapPin size={16} />
                    <span>Geofence: <strong>Active ({sessionConfig.radius}m)</strong></span>
                  </div>
                  {livePresentCount !== null && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', backgroundColor: '#ECFDF5', color: '#047857', padding: '0.25rem 0.65rem', borderRadius: '9999px', fontSize: '0.8rem', fontWeight: 700 }}>
                      <Users size={14} />
                      <span>
                        Checked in: {livePresentCount}{liveEnrolledCount ? ` / ${liveEnrolledCount}` : ''}
                      </span>
                    </div>
                  )}
                </div>
              </section>

              {!projectorMode && (
                <section className="session-live-fallback">
                  <h3>In-person attendance fallback</h3>
                  <p>
                    Verify the student in person before recording attendance manually.
                  </p>
                  <div className="session-live-manual-row">
                    <input
                      className="input-field"
                      value={manualStudentId}
                      onChange={(event) => setManualStudentId(event.target.value)}
                      placeholder="Student ID"
                      aria-label="Student ID for manual attendance"
                      disabled={isRecordingManualAttendance}
                      style={{ minWidth: 0 }}
                    />
                    <button
                      className="btn btn-secondary"
                      type="button"
                      onClick={onRecordManualAttendance}
                      disabled={isRecordingManualAttendance || !manualStudentId.trim() || !manualAttendanceReason.trim()}
                    >
                      {isRecordingManualAttendance ? 'Recording...' : 'Record manually'}
                    </button>
                  </div>
                  <textarea
                    className="input-field"
                    value={manualAttendanceReason}
                    onChange={(event) => setManualAttendanceReason(event.target.value)}
                    placeholder="Reason for manual attendance (required)"
                    aria-label="Reason for manual attendance"
                    maxLength={1000}
                    rows={2}
                    disabled={isRecordingManualAttendance}
                  />
                  {manualAttendanceMessage && (
                    <p role="status" className="session-live-message" style={{ color: manualAttendanceMessage.includes('recorded') ? 'var(--success-color)' : 'var(--error-color)' }}>
                      {manualAttendanceMessage}
                    </p>
                  )}
                </section>
              )}
            </div>

            <button
              onClick={onEndSession}
              className="btn btn-lg btn-danger session-live-end"
            >
              End Class Session
            </button>
          </>
        )}
      </div>
    </div>
  );
}
