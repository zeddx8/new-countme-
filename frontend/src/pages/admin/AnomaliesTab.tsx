import { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import api from '../../lib/api';

interface Anomaly { type: string; key?: string; student_count?: number; student_name?: string; index_number?: string; result?: string; attempt_count?: number; latest_at?: string; reviewer?: string; manual_count?: number }
const labels: Record<string, string> = {
  SHARED_DEVICE: 'Shared device signature',
  REPEATED_FAILED_ATTEMPTS: 'Repeated failed check-ins',
  MANUAL_OVERRIDE_REVIEW: 'Manual override review',
};

export default function AnomaliesTab() {
  const [items, setItems] = useState<Anomaly[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async () => {
    setLoading(true); setError('');
    try { const result = await api.get('/admin/anomalies'); setItems(result.data.items); }
    catch (e: any) { setError(e.response?.data?.message || 'Unable to load review signals.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  return <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', padding: '1.25rem', borderBottom: '1px solid #E2E8F0' }}>
      <div><h2 style={{ fontSize: '1.05rem' }}>Attendance review signals</h2><p style={{ color: 'var(--text-secondary)', fontSize: '.8rem', marginTop: '.25rem' }}>These rules identify records for staff review; they do not determine fraud.</p></div>
      <button className="btn btn-secondary" onClick={() => void load()} disabled={loading}><RefreshCw size={16} /> Refresh</button>
    </header>
    {error && <p role="alert" style={{ padding: '1rem', color: 'var(--error-color)' }}>{error}</p>}
    {loading ? <p style={{ padding: '2rem', textAlign: 'center' }}>Reviewing attendance signals…</p> : <div style={{ display: 'grid', gap: '.75rem', padding: '1rem' }}>
      {items.map((item, index) => <article key={`${item.type}-${item.key || item.index_number || item.reviewer}-${index}`} style={{ display: 'flex', alignItems: 'flex-start', gap: '.75rem', padding: '1rem', border: '1px solid #E2E8F0', borderRadius: 10 }}>
        {item.type === 'SHARED_DEVICE' ? <ShieldAlert color="#B37B00" size={20} /> : <AlertTriangle color="#B37B00" size={20} />}
        <div><strong>{labels[item.type] || item.type}</strong><p style={{ margin: '.25rem 0 0', color: 'var(--text-secondary)', fontSize: '.84rem' }}>
          {item.type === 'SHARED_DEVICE' && <>Hashed device <code>{item.key}</code> is associated with {item.student_count} student accounts.</>}
          {item.type === 'REPEATED_FAILED_ATTEMPTS' && <>{item.student_name} ({item.index_number}) had {item.attempt_count} {item.result} attempts in the last 7 days. Last: {new Date(item.latest_at || '').toLocaleString()}.</>}
          {item.type === 'MANUAL_OVERRIDE_REVIEW' && <>{item.reviewer} recorded {item.manual_count} manual attendance entries. Review their justifications and class context.</>}
        </p></div>
      </article>)}
      {items.length === 0 && <p style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>No records meet the current review thresholds.</p>}
    </div>}
  </section>;
}
