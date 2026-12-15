import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import api from '../lib/api';

export default function VerifyDocket() {
  const [params] = useSearchParams();
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/public/exam-clearance/verify', { params: { student: params.get('student'), offering: params.get('offering'), signature: params.get('signature') } })
      .then(res => setResult(res.data)).catch(e => { setResult(e.response?.data); setError(e.response?.data?.message || 'Docket verification failed.'); });
  }, [params]);
  const verified = result?.verified;
  return <main className="docket-verify"><section className={`docket-result ${verified ? 'verified' : 'rejected'}`}>
    {verified ? <CheckCircle2 size={52} /> : <XCircle size={52} />}
    <p>COUNTME EXAM CLEARANCE</p><h1>{verified ? 'Verified authentic' : 'Not verified'}</h1>
    {result && <><h2>{result.student_name} · {result.index_number}</h2><p>{result.course_code} — {result.course_name}</p><p>Attendance: {result.attendance_rate}% · Required: {result.threshold}%</p></>}
    {error && <p>{error}</p>}
  </section></main>;
}
