import { useEffect, useState } from 'react';
import { Award, RefreshCw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import api from '../lib/api';
import PortalShell from '../components/PortalShell';

interface PortalData {
  student: { name: string; index_number: string; level: number };
  courses: Array<{ offering_id: string; course_code: string; course_name: string; semester: number | string; academic_year: string; sessions_total: number; sessions_attended: number; attendance_rate: number | null; threshold: number; eligible: boolean; docket: null | { verify_url: string } }>;
  history: Array<{ id: string; course_code: string; course_name: string; status: string; method: string; recorded_at: string }>;
}

export default function StudentPortal() {
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = async () => {
    setLoading(true); setError('');
    try { const result = await api.get('/student/me'); setData(result.data); }
    catch (e: any) { setError(e.response?.data?.message || 'Unable to load your attendance right now.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  return <PortalShell title="My attendance">
    <div className="portal-content">
      {error && <div className="portal-alert" role="alert">{error}</div>}
      {loading ? <p className="portal-empty">Loading your attendance…</p> : data && <>
        <section className="portal-welcome">
          <div><p>STUDENT RECORD</p><h2>{data.student.name}</h2><span>{data.student.index_number} · Level {data.student.level}</span></div>
          <button className="portal-refresh" onClick={() => void load()}><RefreshCw size={16} /> Refresh</button>
        </section>
        <section id="clearance" className="portal-section">
          <div className="portal-section-heading"><div><h2>Course attendance & exam clearance</h2><p>Eligibility uses the configured attendance threshold and ended sessions.</p></div></div>
          {data.courses.length === 0 ? <p className="portal-empty">No active course enrollments were found for this account.</p> : <div className="portal-course-grid">
            {data.courses.map(course => <article className="portal-course" key={course.offering_id}>
              <div className="portal-course-title"><span>{course.course_code}</span><h3>{course.course_name}</h3><small>{course.academic_year} · Semester {course.semester}</small></div>
              <div className="portal-rate"><strong>{course.attendance_rate === null ? '—' : `${course.attendance_rate}%`}</strong><span>{course.sessions_attended} of {course.sessions_total} sessions · {course.threshold}% required</span></div>
              <div className={`portal-status ${course.eligible ? 'is-clear' : 'is-risk'}`}><Award size={16} />{course.eligible ? 'Eligible for clearance' : 'Below clearance threshold'}</div>
              {course.docket && <div className="portal-docket"><QRCodeSVG value={course.docket.verify_url} size={112} level="M" aria-label={`Verification QR for ${course.course_code}`} /><p>Show this code to an invigilator. Print this page to keep a paper copy.</p><a href={course.docket.verify_url} target="_blank" rel="noreferrer">Open verification record</a></div>}
            </article>)}
          </div>}
        </section>
        <section id="history" className="portal-section">
          <div className="portal-section-heading"><div><h2>Recent attendance records</h2><p>Latest records across your courses.</p></div></div>
          <div className="portal-table-wrap"><table className="portal-table"><thead><tr><th>Course</th><th>Status</th><th>Method</th><th>Recorded</th></tr></thead><tbody>
            {data.history.map(item => <tr key={item.id}><td><strong>{item.course_code}</strong><small>{item.course_name}</small></td><td>{item.status}</td><td>{item.method}</td><td>{new Date(item.recorded_at).toLocaleString()}</td></tr>)}
            {data.history.length === 0 && <tr><td colSpan={4}>No attendance entries yet.</td></tr>}
          </tbody></table></div>
        </section>
      </>}
    </div>
  </PortalShell>;
}
