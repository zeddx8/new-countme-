import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { CheckCircle, Loader2, Save } from 'lucide-react';
import AccountSecurityCard from '../../components/AccountSecurityCard';
import api from '../../lib/api';

interface SystemSettingsState {
  academic_year: string;
  semester: number;
  attendance_threshold: number;
}

export default function SettingsTab() {
  const [settings, setSettings] = useState<SystemSettingsState>({
    academic_year: `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`,
    semester: 1,
    attendance_threshold: 75,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const isSuperAdmin = sessionStorage.getItem('role') === 'SUPER_ADMIN';

  useEffect(() => {
    let active = true;
    api.get('/admin/settings')
      .then((res) => {
        if (active && res.data) {
          setSettings({
            academic_year: res.data.academic_year,
            semester: Number(res.data.semester) || 1,
            attendance_threshold: Number(res.data.attendance_threshold) || 75,
          });
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMessage(err.response?.data?.message || 'Unable to load system settings.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setSavedMessage('');
    setErrorMessage('');
    try {
      const res = await api.patch('/admin/settings', {
        academic_year: settings.academic_year,
        semester: settings.semester,
        ...(isSuperAdmin ? { attendance_threshold: settings.attendance_threshold } : {}),
      });
      setSettings({
        academic_year: res.data.academic_year,
        semester: Number(res.data.semester) || 1,
        attendance_threshold: Number(res.data.attendance_threshold) || 75,
      });
      setSavedMessage('Settings saved and applied as institution defaults.');
      window.setTimeout(() => setSavedMessage(''), 4000);
    } catch (err: any) {
      setErrorMessage(err.response?.data?.message || 'Failed to save system settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '800px', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <AccountSecurityCard />

      {loading ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 0.75rem', display: 'block' }} />
          Loading system settings...
        </div>
      ) : (
      <form onSubmit={handleSave} className="card">
      <h3 style={{ fontWeight: 700, marginBottom: '0.5rem', fontSize: '1.25rem' }}>System Settings</h3>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '1.75rem' }}>
        Configure persisted academic defaults and the minimum attendance required for exam clearance.
      </p>

      {errorMessage && (
        <div role="alert" style={{ padding: '0.85rem 1rem', marginBottom: '1.25rem', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C', fontSize: '0.875rem' }}>
          {errorMessage}
        </div>
      )}

      <div style={{ display: 'grid', gap: '1.5rem' }}>
        <div style={{ border: '1px solid #E2E8F0', borderRadius: 'var(--radius-md)', padding: '1.5rem' }}>
          <h4 style={{ fontWeight: 600, marginBottom: '1rem' }}>Academic Year</h4>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: '180px' }}>
              <label className="input-label" htmlFor="setting-academic-year">Current Year</label>
              <input
                id="setting-academic-year"
                type="text"
                required
                maxLength={20}
                value={settings.academic_year}
                onChange={(e) => setSettings({ ...settings, academic_year: e.target.value })}
                className="input-field"
                style={{ height: '40px' }}
              />
            </div>
            <div style={{ flex: 1, minWidth: '180px' }}>
              <label className="input-label" htmlFor="setting-semester">Current Semester</label>
              <select
                id="setting-semester"
                value={settings.semester}
                onChange={(e) => setSettings({ ...settings, semester: Number(e.target.value) })}
                className="input-field"
                style={{ height: '40px', appearance: 'auto', cursor: 'pointer' }}
              >
                <option value={1}>Semester 1</option>
                <option value={2}>Semester 2</option>
              </select>
            </div>
          </div>
        </div>

        {isSuperAdmin && <div style={{ border: '1px solid #E2E8F0', borderRadius: 'var(--radius-md)', padding: '1.5rem' }}>
          <h4 style={{ fontWeight: 600, marginBottom: '1rem' }}>Exam clearance</h4>
          <label className="input-label" htmlFor="setting-attendance-threshold">Minimum attendance (%)</label>
          <input id="setting-attendance-threshold" className="input-field" type="number" min={1} max={100} required value={settings.attendance_threshold} onChange={event => setSettings({ ...settings, attendance_threshold: Number(event.target.value) })} style={{ maxWidth: 220 }} />
          <p style={{ color: 'var(--text-secondary)', fontSize: '.8rem', marginTop: '.5rem' }}>A course docket is issued only after at least one ended class session and the student meets this threshold.</p>
        </div>}

        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <button type="submit" className="btn btn-primary" disabled={saving} style={{ minWidth: '160px' }}>
            {saving ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : <><Save size={16} /> Save Settings</>}
          </button>
          {savedMessage && (
            <span role="status" style={{ color: 'var(--success-color)', fontSize: '0.875rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <CheckCircle size={16} /> {savedMessage}
            </span>
          )}
        </div>
      </div>
    </form>
      )}
    </div>
  );
}
