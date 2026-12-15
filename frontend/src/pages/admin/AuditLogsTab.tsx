import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import api from '../../lib/api';

interface LogEntry { id: string; action: string; target_type: string | null; target_id: string | null; ip_address: string | null; metadata: Record<string, unknown> | null; created_at: string; actor?: { name: string; email: string } | null }

export default function AuditLogsTab() {
  const [rows, setRows] = useState<LogEntry[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [action, setAction] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError('');
    api.get('/admin/audit-logs', { params: { page, ...(action ? { action } : {}) } })
      .then(({ data }) => { if (!cancelled) { setRows(data.data); setLastPage(data.last_page); } })
      .catch(e => { if (!cancelled) setError(e.response?.data?.message || 'Unable to load audit records.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, action, refreshKey]);
  return <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', padding: '1.25rem', borderBottom: '1px solid #E2E8F0', flexWrap: 'wrap' }}>
      <div><h2 style={{ fontSize: '1.05rem' }}>System audit trail</h2><p style={{ color: 'var(--text-secondary)', fontSize: '.8rem', marginTop: '.25rem' }}>Session lifecycle, attendance changes, appeals and account controls.</p></div>
      <div style={{ display: 'flex', gap: '.5rem' }}>
        <select className="input-field" aria-label="Filter by action" value={action} onChange={e => { setPage(1); setAction(e.target.value); }} style={{ width: 'auto' }}>
          <option value="">All actions</option><option>ATTENDANCE_RECORDED</option><option>SESSION_STARTED</option><option>SESSION_QR_ROTATED</option><option>SESSION_ENDED</option><option>ATTENDANCE_APPEAL_REVIEWED</option><option>FACE_REFERENCE_DELETED</option><option>ATTENDANCE_DEVICE_RESET</option><option>STUDENT_PORTAL_INVITED</option><option>USER_CREATED</option><option>USER_UPDATED</option><option>USER_STATUS_CHANGED</option><option>SYSTEM_SETTINGS_UPDATED</option>
        </select>
        <button className="btn btn-secondary" onClick={() => setRefreshKey(v => v + 1)} aria-label="Refresh audit records"><RefreshCw size={16} /></button>
      </div>
    </header>
    {error && <p role="alert" style={{ padding: '1rem', color: 'var(--error-color)' }}>{error}</p>}
    <div className="table-responsive"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.82rem' }}>
      <thead><tr style={{ textAlign: 'left', background: '#F8FAFC', color: 'var(--text-secondary)' }}><th style={{ padding: '.8rem' }}>When</th><th style={{ padding: '.8rem' }}>Action</th><th style={{ padding: '.8rem' }}>Actor</th><th style={{ padding: '.8rem' }}>Target</th><th style={{ padding: '.8rem' }}>Details</th></tr></thead>
      <tbody>{loading ? <tr><td colSpan={5} style={{ padding: '2rem', textAlign: 'center' }}>Loading…</td></tr> : rows.map(row => <tr key={row.id} style={{ borderTop: '1px solid #E2E8F0' }}>
        <td style={{ padding: '.8rem', whiteSpace: 'nowrap' }}>{new Date(row.created_at).toLocaleString()}</td><td style={{ padding: '.8rem', fontWeight: 700 }}>{row.action}</td><td style={{ padding: '.8rem' }}>{row.actor?.name || 'System'}<small style={{ display: 'block', color: 'var(--text-secondary)' }}>{row.actor?.email || ''}</small></td><td style={{ padding: '.8rem' }}>{row.target_type || '—'}<small style={{ display: 'block', color: 'var(--text-secondary)' }}>{row.target_id || ''}</small></td><td style={{ padding: '.8rem', maxWidth: 320, overflowWrap: 'anywhere' }}>{JSON.stringify(row.metadata || {})}</td>
      </tr>)}{!loading && rows.length === 0 && <tr><td colSpan={5} style={{ padding: '2rem', textAlign: 'center' }}>No audit events found.</td></tr>}</tbody>
    </table></div>
    <footer style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '.6rem', padding: '.75rem 1rem' }}><button className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}><ChevronLeft size={15} /> Previous</button><span style={{ fontSize: '.8rem' }}>Page {page} of {lastPage}</span><button className="btn btn-secondary btn-sm" disabled={page >= lastPage} onClick={() => setPage(p => p + 1)}>Next <ChevronRight size={15} /></button></footer>
  </section>;
}
