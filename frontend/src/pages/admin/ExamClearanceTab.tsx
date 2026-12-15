import { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import api from '../../lib/api';

interface Offering { id: string; course_code: string; course_name: string; semester: number | string; academic_year: string; course?: { course_code: string; course_name: string } }
interface StudentClearance { student_id: string; name: string; index_number: string; level: number; sessions_attended: number; sessions_total: number; attendance_rate: number | null; threshold: number; eligible: boolean; verify_url: string | null }

export default function ExamClearanceTab() {
  const role = sessionStorage.getItem('role');
  const [offerings, setOfferings] = useState<Offering[]>([]);
  const [offeringId, setOfferingId] = useState('');
  const [rows, setRows] = useState<StudentClearance[]>([]);
  const [course, setCourse] = useState<{ course_code: string; course_name: string; academic_year: string; semester: number | string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const endpoint = role === 'LECTURER' ? '/courses' : '/admin/offerings';
    api.get(endpoint).then(res => {
      const values = Array.isArray(res.data) ? res.data : (res.data.data || []);
      setOfferings(values);
      if (values[0]?.id) setOfferingId(values[0].id);
    }).catch(err => setError(err.response?.data?.message || 'Unable to load course offerings.'));
  }, [role]);
  useEffect(() => {
    if (!offeringId) return;
    setLoading(true); setError('');
    api.get(`/offerings/${offeringId}/exam-clearance`).then(res => { setRows(res.data.students); setCourse(res.data.course); })
      .catch(err => setError(err.response?.data?.message || 'Unable to load clearance roster.'))
      .finally(() => setLoading(false));
  }, [offeringId]);
  const exportCsv = () => {
    if (!rows.length || !course) return;
    const escape = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const content = [['Course', course.course_code], ['Academic year', course.academic_year], ['Semester', course.semester], [], ['Index number', 'Student', 'Attendance', 'Attended sessions', 'Total sessions', 'Threshold', 'Clearance'], ...rows.map(row => [row.index_number, row.name, row.attendance_rate == null ? '' : `${row.attendance_rate}%`, `${row.sessions_attended}`, `${row.sessions_total}`, `${row.threshold}%`, row.eligible ? 'ELIGIBLE' : 'NOT ELIGIBLE'])]
      .map(line => line.map(escape).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `${course.course_code}-exam-clearance.csv`; link.click(); URL.revokeObjectURL(url);
  };
  return <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
    <header style={{ padding: '1.25rem', borderBottom: '1px solid #E2E8F0', display: 'flex', gap: '1rem', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <div><h2 style={{ fontSize: '1.05rem' }}>Exam clearance roster</h2><p style={{ color: 'var(--text-secondary)', fontSize: '.8rem', marginTop: '.25rem' }}>Eligibility is calculated from ended sessions and the institution threshold.</p></div>
      <div style={{ display: 'flex', gap: '.5rem' }}><select className="input-field" aria-label="Course offering" value={offeringId} onChange={e => setOfferingId(e.target.value)} style={{ width: 'auto', minWidth: 220 }}><option value="">Select course</option>{offerings.map(item => <option key={item.id} value={item.id}>{item.course_code || item.course?.course_code} · {item.academic_year} / S{item.semester}</option>)}</select><button type="button" className="btn btn-secondary" onClick={exportCsv} disabled={!rows.length}><Download size={16} /> CSV</button></div>
    </header>
    {course && <p style={{ padding: '0 1.25rem', color: 'var(--text-secondary)' }}>{course.course_name} · {course.academic_year} · Semester {course.semester}</p>}
    {error && <p role="alert" style={{ padding: '1rem', color: 'var(--error-color)' }}>{error}</p>}
    {loading ? <p style={{ padding: '2rem', textAlign: 'center' }}><Loader2 className="animate-spin" size={18} /> Loading roster…</p> : <div className="table-responsive"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.83rem' }}><thead><tr style={{ textAlign: 'left', background: '#F8FAFC', color: 'var(--text-secondary)' }}>{['Index', 'Student', 'Attendance', 'Sessions', 'Status'].map(x => <th key={x} style={{ padding: '.8rem' }}>{x}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.student_id} style={{ borderTop: '1px solid #E2E8F0' }}><td style={{ padding: '.8rem' }}>{row.index_number}</td><td style={{ padding: '.8rem' }}>{row.name}</td><td style={{ padding: '.8rem' }}>{row.attendance_rate == null ? '—' : `${row.attendance_rate}%`} <small style={{ color: 'var(--text-secondary)' }}> / {row.threshold}%</small></td><td style={{ padding: '.8rem' }}>{row.sessions_attended} / {row.sessions_total}</td><td style={{ padding: '.8rem', color: row.eligible ? 'var(--success-color)' : 'var(--warning-color)', fontWeight: 700 }}>{row.eligible ? 'Eligible' : row.sessions_total === 0 ? 'No sessions' : 'Below threshold'}{row.verify_url && <a href={row.verify_url} target="_blank" rel="noreferrer" style={{ display: 'block', fontSize: '.72rem' }}>Verification link</a>}</td></tr>)}{!rows.length && <tr><td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>{offeringId ? 'No active students in this offering.' : 'Choose an offering to view its cohort.'}</td></tr>}</tbody></table></div>}
  </section>;
}
