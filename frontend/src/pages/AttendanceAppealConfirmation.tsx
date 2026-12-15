import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle, Loader2, XCircle } from 'lucide-react';
import api from '../lib/api';

type ConfirmationState = 'loading' | 'success' | 'error';

export default function AttendanceAppealConfirmation() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<ConfirmationState>('loading');
  const [message, setMessage] = useState('Confirming your request...');

  useEffect(() => {
    let active = true;
    const confirmAppeal = async () => {
      try {
        const response = await api.post('/public/attendance-appeals/confirm', { token });
        if (active) {
          setMessage(response.data.message);
          setState('success');
        }
      } catch (requestError: any) {
        if (active) {
          setMessage(requestError.response?.data?.message || 'Unable to confirm this request.');
          setState('error');
        }
      }
    };
    if (token) confirmAppeal();
    return () => { active = false; };
  }, [token]);

  return (
    <main style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '1rem', background: 'var(--bg-primary)' }}>
      <section className="card" role="status" style={{ maxWidth: '480px', width: '100%', padding: '2.5rem', textAlign: 'center' }}>
        {state === 'loading' ? <Loader2 className="animate-spin" size={40} color="var(--primary-color)" /> : null}
        {state === 'success' ? <CheckCircle size={44} color="var(--success-color)" /> : null}
        {state === 'error' ? <XCircle size={44} color="var(--error-color)" /> : null}
        <h1 style={{ fontSize: '1.4rem', fontWeight: 800, margin: '1rem 0 0.5rem' }}>
          {state === 'success' ? 'Request confirmed' : state === 'error' ? 'Unable to confirm' : 'Confirming request'}
        </h1>
        <p style={{ color: 'var(--text-secondary)' }}>{message}</p>
      </section>
    </main>
  );
}
