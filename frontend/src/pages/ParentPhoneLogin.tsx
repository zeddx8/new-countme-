import { useState } from 'react';
import { ArrowLeft, Fingerprint, Loader2, Phone } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../lib/api';

export default function ParentPhoneLogin() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const login = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await api.post('/public/parent/phone-login', { phone });
      sessionStorage.setItem('token', response.data.access_token);
      sessionStorage.setItem('role', response.data.user.role);
      sessionStorage.setItem('userId', String(response.data.user.id));
      sessionStorage.setItem('userName', response.data.user.name);
      navigate('/parent', { replace: true });
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to sign in with this phone number.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1rem', background: 'var(--bg-primary)' }}>
      <section className="card" style={{ maxWidth: '440px', width: '100%', padding: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', color: 'var(--primary-color)', marginBottom: '1.25rem' }}>
          <Fingerprint size={28} />
          <span style={{ fontSize: '1.25rem', fontWeight: 800 }}>CountMe</span>
        </div>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.4rem' }}>Parent sign in</h1>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
          Enter the phone number the student provided during face enrollment.
        </p>
        <div role="note" style={{ padding: '0.85rem', marginBottom: '1rem', borderRadius: '8px', background: '#FFF7E6', color: '#713F12', fontSize: '0.85rem' }}>
          Temporary local-development access: anyone who knows this number can open its linked attendance records. This sign-in is disabled outside local development.
        </div>
        {error && <div role="alert" style={{ padding: '0.85rem', marginBottom: '1rem', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C' }}>{error}</div>}
        <form onSubmit={login}>
          <label className="input-label">Parent phone number</label>
          <input
            type="tel"
            inputMode="numeric"
            className="input-field"
            required
            maxLength={15}
            pattern="[0-9]{9,15}"
            autoComplete="tel"
            placeholder="Digits only, e.g. 0554024046"
            value={phone}
            onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(0, 15))}
            style={{ marginBottom: '1rem' }}
          />
          <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%', minHeight: '46px' }}>
            {busy ? <><Loader2 size={18} className="animate-spin" /> Please wait...</> : <><Phone size={18} /> Continue to parent portal</>}
          </button>
        </form>
        <p style={{ marginTop: '1.25rem', textAlign: 'center', fontSize: '0.9rem', display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: 'var(--primary-color)', textDecoration: 'none' }}>
            <ArrowLeft size={16} /> Back to sign in
          </Link>
          <Link to="/parent/activate" style={{ color: 'var(--primary-color)', textDecoration: 'none', fontWeight: 600 }}>
            Activate via email code
          </Link>
        </p>
      </section>
    </main>
  );
}
