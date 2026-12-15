import { useEffect, useState } from 'react';
import { Check, RefreshCw, X } from 'lucide-react';
import api from '../lib/api';

interface AttendanceAppeal {
  id: string;
  student_name: string;
  index_number: string;
  course_code: string;
  course_name: string;
  reason: string;
  submitted_at: string;
}

export default function AttendanceAppealsTab() {
  const [appeals, setAppeals] = useState<AttendanceAppeal[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const fetchAppeals = async () => {
    setLoading(true);
    setMessage('');
    try {
      const response = await api.get('/attendance-appeals');
      setAppeals(response.data);
    } catch (requestError: any) {
      setMessage(requestError.response?.data?.message || 'Unable to load attendance appeals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAppeals(); }, []);

  const review = async (appeal: AttendanceAppeal, decision: 'APPROVED' | 'DENIED') => {
    const reviewNote = notes[appeal.id]?.trim();
    if (!reviewNote) {
      setMessage('Add a short review note before deciding this appeal.');
      return;
    }
    setSavingId(appeal.id);
    setMessage('');
    try {
      await api.post(`/attendance-appeals/${appeal.id}/review`, { decision, review_note: reviewNote });
      setAppeals((current) => current.filter((item) => item.id !== appeal.id));
    } catch (requestError: any) {
      setMessage(requestError.response?.data?.message || 'Unable to review this attendance appeal.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className="animate-fade-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem' }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, margin: 0 }}>Attendance review requests</h2>
          <p style={{ color: 'var(--text-secondary)', marginTop: '0.35rem' }}>Review requests from students who could not complete automated verification.</p>
        </div>
        <button className="btn btn-secondary" type="button" onClick={fetchAppeals} disabled={loading}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>
      {message && <p role="alert" style={{ color: 'var(--error-color)', marginBottom: '1rem' }}>{message}</p>}
      {loading ? (
        <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading review requests...</p>
      ) : appeals.length === 0 ? (
        <div className="card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>There are no pending attendance review requests.</div>
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {appeals.map((appeal) => (
            <article key={appeal.id} className="card" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                  <h3 style={{ margin: 0, fontWeight: 700 }}>{appeal.student_name} ({appeal.index_number})</h3>
                  <p style={{ color: 'var(--text-secondary)', marginTop: '0.35rem' }}>{appeal.course_code} · {appeal.course_name}</p>
                </div>
                <time style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{new Date(appeal.submitted_at).toLocaleString()}</time>
              </div>
              <p style={{ margin: '1rem 0', whiteSpace: 'pre-wrap' }}>{appeal.reason}</p>
              <label htmlFor={`appeal-note-${appeal.id}`} style={{ display: 'block', fontWeight: 600, fontSize: '0.875rem', marginBottom: '0.4rem' }}>Review note</label>
              <textarea
                id={`appeal-note-${appeal.id}`}
                className="input-field"
                rows={2}
                maxLength={1000}
                value={notes[appeal.id] || ''}
                onChange={(event) => setNotes((current) => ({ ...current, [appeal.id]: event.target.value }))}
                placeholder="Record the reason for your decision."
                style={{ width: '100%', resize: 'vertical' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.75rem' }}>
                <button className="btn btn-secondary" type="button" disabled={savingId === appeal.id} onClick={() => review(appeal, 'DENIED')}>
                  <X size={16} /> Deny
                </button>
                <button className="btn btn-primary" type="button" disabled={savingId === appeal.id} onClick={() => review(appeal, 'APPROVED')}>
                  <Check size={16} /> {savingId === appeal.id ? 'Saving...' : 'Approve attendance'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
