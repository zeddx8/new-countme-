import { CheckCircle, RefreshCw } from 'lucide-react';
import AccountSecurityCard from '../../components/AccountSecurityCard';
import type { LecturerPreferences, LecturerProfile } from './types';

interface Props {
  userEmail: string;
  draftProfile: LecturerProfile;
  setDraftProfile: (p: LecturerProfile) => void;
  draftPreferences: LecturerPreferences;
  setDraftPreferences: (p: LecturerPreferences) => void;
  isSaving: boolean;
  saveSuccess: boolean;
  saveError?: string;
  onSave: () => void;
  onEmailUpdated?: (email: string) => void;
}

export default function LecturerSettingsTab({
  userEmail,
  draftProfile,
  setDraftProfile,
  draftPreferences,
  setDraftPreferences,
  isSaving,
  saveSuccess,
  saveError,
  onSave,
  onEmailUpdated,
}: Props) {
  return (
    <div className="animate-fade-in" style={{ maxWidth: '800px' }}>
      <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '1.5rem' }}>Account Settings</h2>
      {saveError && (
        <div role="alert" style={{ padding: '0.85rem 1rem', marginBottom: '1.25rem', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.875rem', fontWeight: 600 }}>
          {saveError}
        </div>
      )}

      <div style={{ backgroundColor: 'var(--surface-color)', borderRadius: 'var(--radius-lg)', border: '1px solid #E2E8F0', overflow: 'hidden', marginBottom: '2rem' }}>
        <div style={{ padding: '1.5rem', borderBottom: '1px solid #E2E8F0' }}>
          <h3 style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--text-primary)' }}>Profile Information</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>Update your profile details.</p>
        </div>
        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
            <div>
              <label className="input-label">First Name</label>
              <input
                type="text"
                className="input-field"
                value={draftProfile.firstName}
                onChange={(e) => setDraftProfile({ ...draftProfile, firstName: e.target.value })}
              />
            </div>
            <div>
              <label className="input-label">Last Name</label>
              <input
                type="text"
                className="input-field"
                value={draftProfile.lastName}
                onChange={(e) => setDraftProfile({ ...draftProfile, lastName: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="input-label">Email Address</label>
            <input
              type="email"
              className="input-field"
              value={userEmail || '—'}
              disabled
              style={{ backgroundColor: '#F1F5F9', color: '#64748B' }}
            />
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '0.35rem' }}>
              Change your email address or password in the sections below.
            </p>
          </div>
        </div>
      </div>

      <div style={{ backgroundColor: 'var(--surface-color)', borderRadius: 'var(--radius-lg)', border: '1px solid #E2E8F0', overflow: 'hidden', marginBottom: '2rem' }}>
        <div style={{ padding: '1.5rem', borderBottom: '1px solid #E2E8F0' }}>
          <h3 style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--text-primary)' }}>Security &amp; Geofencing Defaults</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>Configure location enforcement, QR refresh speed, and geofence defaults for your sessions.</p>
        </div>
        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '1rem', borderBottom: '1px solid #F1F5F9', gap: '1rem' }}>
            <div>
              <label htmlFor="lecturer-require-location" style={{ fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer' }}>
                Require Location Services
              </label>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                Students must have GPS enabled to mark attendance.
              </p>
            </div>
            <input
              id="lecturer-require-location"
              type="checkbox"
              checked={draftPreferences.requireLocation}
              onChange={(e) => setDraftPreferences({ ...draftPreferences, requireLocation: e.target.checked })}
              style={{ width: '18px', height: '18px', cursor: 'pointer' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '1rem', borderBottom: '1px solid #F1F5F9', gap: '1rem', flexWrap: 'wrap' }}>
            <div>
              <label htmlFor="lecturer-qr-ttl" style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                Dynamic QR Refresh Rate (seconds)
              </label>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                Default lifetime for rotated class QR codes (10–60s).
              </p>
            </div>
            <input
              id="lecturer-qr-ttl"
              type="number"
              min={10}
              max={60}
              required
              value={draftPreferences.qrSpeed}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                setDraftPreferences({
                  ...draftPreferences,
                  qrSpeed: Number.isNaN(parsed) ? 15 : Math.min(60, Math.max(10, parsed)),
                });
              }}
              className="input-field"
              style={{ width: '90px', height: '40px', textAlign: 'center', padding: '0 0.5rem' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
            <div>
              <label htmlFor="lecturer-radius" style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                Default Geofence Radius (meters)
              </label>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
                Default allowed distance from lecture coordinates (10–500m).
              </p>
            </div>
            <input
              id="lecturer-radius"
              type="number"
              min={10}
              max={500}
              required
              value={draftPreferences.radius}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                setDraftPreferences({
                  ...draftPreferences,
                  radius: Number.isNaN(parsed) ? 50 : Math.min(500, Math.max(10, parsed)),
                });
              }}
              className="input-field"
              style={{ width: '90px', height: '40px', textAlign: 'center', padding: '0 0.5rem' }}
            />
          </div>

          <div style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button
              className="btn btn-primary"
              onClick={onSave}
              disabled={isSaving}
              style={{ minWidth: '160px', opacity: isSaving ? 0.8 : 1 }}
            >
              {isSaving ? <><RefreshCw size={16} className="animate-spin" style={{ marginRight: '0.5rem' }} /> Saving...</> : 'Save Settings'}
            </button>
            {saveSuccess && (
              <span className="animate-fade-in" style={{ color: 'var(--success-color)', fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <CheckCircle size={16} /> Preferences updated!
              </span>
            )}
          </div>
        </div>
      </div>

      <AccountSecurityCard initialEmail={userEmail} onEmailUpdated={onEmailUpdated} />
    </div>
  );
}
