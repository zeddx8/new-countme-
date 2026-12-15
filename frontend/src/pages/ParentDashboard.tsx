import { useEffect, useState } from 'react';
import { BookOpen, CheckCircle, Clock, Fingerprint, LogOut, RefreshCw, Settings, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import AccountSecurityCard from '../components/AccountSecurityCard';
import api from '../lib/api';

interface Ward {
  id: string;
  name: string;
  index_number: string;
  level: number;
  department: string | null;
  total_sessions: number;
  attended_sessions: number;
  attendance_percentage: number | null;
}

interface CourseAttendance {
  course_code: string;
  course_name: string;
  level: number;
  semester: string;
  academic_year: string;
  total_sessions: number;
  attended_sessions: number;
  attendance_percentage: number | null;
}

interface AttendanceEntry {
  id: string;
  course_code: string;
  course_name: string;
  level: number;
  semester: string;
  status: string;
  method: string;
  recorded_at: string;
}

interface WardAttendance {
  student: Ward;
  summary: {
    total_sessions: number;
    attended_sessions: number;
    attendance_percentage: number | null;
  };
  courses: CourseAttendance[];
  history: AttendanceEntry[];
}

const percentageLabel = (percentage: number | null) => percentage === null ? '—' : `${percentage}%`;

export default function ParentDashboard() {
  const navigate = useNavigate();
  const [wards, setWards] = useState<Ward[]>([]);
  const [selectedWardId, setSelectedWardId] = useState('');
  const [attendance, setAttendance] = useState<WardAttendance | null>(null);
  const [loadingWards, setLoadingWards] = useState(true);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [smsNotificationsEnabled, setSmsNotificationsEnabled] = useState(false);
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(true);
  const [savingSmsPreference, setSavingSmsPreference] = useState(false);
  const [savingEmailPreference, setSavingEmailPreference] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<'attendance' | 'account'>('attendance');

  useEffect(() => {
    const fetchWards = async () => {
      setLoadingWards(true);
      setError('');
      try {
        const [wardsResponse, preferencesResponse] = await Promise.all([
          api.get('/parent/wards'),
          api.get('/parent/preferences'),
        ]);
        setWards(wardsResponse.data);
        setSmsNotificationsEnabled(Boolean(preferencesResponse.data.sms_notifications_enabled));
        setEmailNotificationsEnabled(Boolean(preferencesResponse.data.email_notifications_enabled));
        setSelectedWardId((current) => wardsResponse.data.some((ward: Ward) => ward.id === current)
          ? current
          : wardsResponse.data[0]?.id || '');
      } catch (requestError: any) {
        setError(requestError.response?.data?.message || 'Unable to load linked students.');
      } finally {
        setLoadingWards(false);
      }
    };
    fetchWards();
  }, [refreshKey]);

  const updateSmsPreference = async (enabled: boolean) => {
    setSavingSmsPreference(true);
    setError('');
    try {
      const response = await api.patch('/parent/preferences', { sms_notifications_enabled: enabled });
      setSmsNotificationsEnabled(Boolean(response.data.sms_notifications_enabled));
      if (response.data.email_notifications_enabled !== undefined) {
        setEmailNotificationsEnabled(Boolean(response.data.email_notifications_enabled));
      }
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to update SMS notification settings.');
    } finally {
      setSavingSmsPreference(false);
    }
  };

  const updateEmailPreference = async (enabled: boolean) => {
    setSavingEmailPreference(true);
    setError('');
    try {
      const response = await api.patch('/parent/preferences', { email_notifications_enabled: enabled });
      setEmailNotificationsEnabled(Boolean(response.data.email_notifications_enabled));
      if (response.data.sms_notifications_enabled !== undefined) {
        setSmsNotificationsEnabled(Boolean(response.data.sms_notifications_enabled));
      }
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to update email notification settings.');
    } finally {
      setSavingEmailPreference(false);
    }
  };

  useEffect(() => {
    if (!selectedWardId) {
      setAttendance(null);
      return;
    }
    const fetchAttendance = async () => {
      setLoadingAttendance(true);
      setError('');
      try {
        const response = await api.get(`/parent/wards/${selectedWardId}/attendance`);
        setAttendance(response.data);
      } catch (requestError: any) {
        setError(requestError.response?.data?.message || 'Unable to load attendance history.');
      } finally {
        setLoadingAttendance(false);
      }
    };
    fetchAttendance();
  }, [selectedWardId, refreshKey]);

  const handleLogout = async () => {
    try {
      await api.post('/logout');
    } catch {
      // Local credentials must still be cleared when the API is unavailable.
    }
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('role');
    sessionStorage.removeItem('userId');
    sessionStorage.removeItem('userName');
    sessionStorage.removeItem('userEmail');
    navigate('/', { replace: true });
  };

  const parentName = sessionStorage.getItem('userName') || 'Parent';

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)' }}>
      <header style={{ background: 'white', borderBottom: '1px solid #E2E8F0', padding: '1rem clamp(1rem, 4vw, 3rem)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: 'var(--primary-color)' }}>
          <Fingerprint size={30} />
          <div>
            <strong style={{ display: 'block', fontSize: '1.15rem' }}>CountMe</strong>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Parent Portal</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{parentName}</span>
          <button
            className={activeTab === 'account' ? 'btn btn-primary' : 'btn btn-secondary'}
            onClick={() => setActiveTab((tab) => (tab === 'account' ? 'attendance' : 'account'))}
            style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center' }}
          >
            <Settings size={16} /> {activeTab === 'account' ? 'Back to Attendance' : 'Account & Security'}
          </button>
          <button className="btn btn-secondary" onClick={handleLogout} style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center' }}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </header>

      <main style={{ maxWidth: '1180px', margin: '0 auto', padding: 'clamp(1rem, 3vw, 2rem)' }}>
        {activeTab === 'account' ? (
          <div style={{ maxWidth: '800px', margin: '0 auto' }}>
            <div style={{ marginBottom: '1.5rem' }}>
              <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800 }}>Account &amp; Security</h1>
              <p style={{ margin: '0.35rem 0 0', color: 'var(--text-secondary)' }}>
                Update your email address, change your password, or send yourself a password reset token.
              </p>
            </div>
            <AccountSecurityCard />
          </div>
        ) : (
          <>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800 }}>Student attendance</h1>
            <p style={{ margin: '0.35rem 0 0', color: 'var(--text-secondary)' }}>Read-only attendance updates for your verified student links.</p>
          </div>
          <button className="btn btn-secondary" onClick={() => setRefreshKey((key) => key + 1)} disabled={loadingWards || loadingAttendance} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <RefreshCw size={16} className={loadingWards || loadingAttendance ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {error && <div role="alert" style={{ marginBottom: '1rem', padding: '0.9rem 1rem', border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#B91C1C', borderRadius: '10px' }}>{error}</div>}

        {loadingWards ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>Loading linked students...</div>
        ) : wards.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
            <Users size={40} color="var(--primary-color)" style={{ margin: '0 auto 0.75rem' }} />
            <h2 style={{ margin: '0 0 0.5rem' }}>No linked students yet</h2>
            <p style={{ color: 'var(--text-secondary)', margin: 0 }}>A student must enter your contact details during first face enrollment. Once you verify your phone, their attendance will appear here.</p>
          </div>
        ) : (
          <>
            <section className="card" style={{ marginBottom: '1.25rem' }}>
              <div style={{ marginBottom: '0.85rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Attendance Notifications (SMS &amp; Email)</h2>
                <p style={{ margin: '0.3rem 0 0', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Choose how you receive verified check-in alerts for your wards. CountMe supports dual delivery: if mobile telco network issues delay SMS, verified email delivers the attendance alert without interruption.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.85rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.85rem 1rem', background: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                  <div>
                    <strong style={{ fontSize: '0.9rem', display: 'block' }}>SMS Alerts</strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Instant text message to your phone</span>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    <input
                      type="checkbox"
                      checked={smsNotificationsEnabled}
                      disabled={savingSmsPreference}
                      onChange={(event) => updateSmsPreference(event.target.checked)}
                    />
                    <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                      {savingSmsPreference ? 'Saving...' : smsNotificationsEnabled ? 'On' : 'Off'}
                    </span>
                  </label>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.85rem 1rem', background: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                  <div>
                    <strong style={{ fontSize: '0.9rem', display: 'block' }}>Email Alerts</strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Detailed summary &amp; fallback delivery</span>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    <input
                      type="checkbox"
                      checked={emailNotificationsEnabled}
                      disabled={savingEmailPreference}
                      onChange={(event) => updateEmailPreference(event.target.checked)}
                    />
                    <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                      {savingEmailPreference ? 'Saving...' : emailNotificationsEnabled ? 'On' : 'Off'}
                    </span>
                  </label>
                </div>
              </div>
            </section>
            <section className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
              <div>
                <label htmlFor="ward-select" className="input-label">Choose student</label>
                <select
                  id="ward-select"
                  className="input-field"
                  value={selectedWardId}
                  onChange={(event) => setSelectedWardId(event.target.value)}
                  style={{ minWidth: 'min(320px, 80vw)', appearance: 'auto' }}
                >
                  {wards.map((ward) => (
                    <option key={ward.id} value={ward.id}>{ward.name} · {ward.index_number}</option>
                  ))}
                </select>
              </div>
              {attendance && (
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                  Level {attendance.student.level}{attendance.student.department ? ` · ${attendance.student.department}` : ''}
                </div>
              )}
            </section>

            {loadingAttendance ? (
              <div className="card" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>Loading attendance...</div>
            ) : attendance && (
              <>
                <section className="stats-grid" style={{ marginBottom: '1.25rem' }}>
                  <div className="stat-card">
                    <span className="stat-title">Attendance rate</span>
                    <span className="stat-value">{percentageLabel(attendance.summary.attendance_percentage)}</span>
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Across completed classes</span>
                  </div>
                  <div className="stat-card">
                    <span className="stat-title">Attended classes</span>
                    <span className="stat-value">{attendance.summary.attended_sessions}</span>
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Marked present or late</span>
                  </div>
                  <div className="stat-card">
                    <span className="stat-title">Completed classes</span>
                    <span className="stat-value">{attendance.summary.total_sessions}</span>
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Across enrolled courses</span>
                  </div>
                </section>

                <section className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '1.25rem' }}>
                  <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <BookOpen size={18} color="var(--primary-color)" />
                    <h2 style={{ fontSize: '1.05rem', margin: 0 }}>Course attendance</h2>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '650px' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', background: '#F8FAFC', color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                          <th style={{ padding: '0.8rem 1rem' }}>Course</th>
                          <th style={{ padding: '0.8rem 1rem' }}>Level / Semester</th>
                          <th style={{ padding: '0.8rem 1rem' }}>Academic year</th>
                          <th style={{ padding: '0.8rem 1rem' }}>Attended</th>
                          <th style={{ padding: '0.8rem 1rem' }}>Rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {attendance.courses.map((course) => (
                          <tr key={`${course.course_code}-${course.academic_year}-${course.semester}`} style={{ borderTop: '1px solid #F1F5F9' }}>
                            <td style={{ padding: '0.85rem 1rem' }}><strong>{course.course_code}</strong><div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{course.course_name}</div></td>
                            <td style={{ padding: '0.85rem 1rem' }}>L{course.level} · S{course.semester}</td>
                            <td style={{ padding: '0.85rem 1rem' }}>{course.academic_year}</td>
                            <td style={{ padding: '0.85rem 1rem' }}>{course.attended_sessions} / {course.total_sessions}</td>
                            <td style={{ padding: '0.85rem 1rem', fontWeight: 700 }}>{percentageLabel(course.attendance_percentage)}</td>
                          </tr>
                        ))}
                        {attendance.courses.length === 0 && <tr><td colSpan={5} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>No active course enrollments.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <Clock size={18} color="var(--primary-color)" />
                    <h2 style={{ fontSize: '1.05rem', margin: 0 }}>Recent attendance activity</h2>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '650px' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', background: '#F8FAFC', color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                          <th style={{ padding: '0.8rem 1rem' }}>Date and time</th>
                          <th style={{ padding: '0.8rem 1rem' }}>Course</th>
                          <th style={{ padding: '0.8rem 1rem' }}>Status</th>
                          <th style={{ padding: '0.8rem 1rem' }}>Verification method</th>
                        </tr>
                      </thead>
                      <tbody>
                        {attendance.history.map((entry) => (
                          <tr key={entry.id} style={{ borderTop: '1px solid #F1F5F9' }}>
                            <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>{new Date(entry.recorded_at).toLocaleString()}</td>
                            <td style={{ padding: '0.85rem 1rem' }}><strong>{entry.course_code}</strong><div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{entry.course_name} · L{entry.level} · S{entry.semester}</div></td>
                            <td style={{ padding: '0.85rem 1rem' }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}><CheckCircle size={15} color="var(--success-color)" />{entry.status}</span></td>
                            <td style={{ padding: '0.85rem 1rem' }}>{entry.method === 'VERIFIED' ? 'Face / QR verified' : 'Lecturer recorded'}</td>
                          </tr>
                        ))}
                        {attendance.history.length === 0 && <tr><td colSpan={4} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-secondary)' }}>No attendance records yet.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
          </>
        )}
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '1.25rem' }}>This portal is read-only. Attendance records can only be updated by authorized teaching staff.</p>
          </>
        )}
      </main>
    </div>
  );
}
