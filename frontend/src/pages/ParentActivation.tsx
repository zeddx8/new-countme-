import { useState } from 'react';
import { ArrowLeft, Fingerprint, Loader2, Mail } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../lib/api';

export default function ParentActivation() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [phone, setPhone] = useState(searchParams.get('phone') || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codeSent, setCodeSent] = useState(Boolean(searchParams.get('email') && searchParams.get('phone')));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const requestCode = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await api.post('/public/parent/verification/send', { email, phone });
      setCodeSent(true);
      setMessage(response.data.message);
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to send a verification email. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const activateAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await api.post('/public/parent/verification/complete', {
        email,
        phone,
        code,
        password: password || undefined,
        sms_opt_in: false,
      });
      sessionStorage.setItem('token', response.data.access_token);
      sessionStorage.setItem('role', response.data.user.role);
      sessionStorage.setItem('userId', String(response.data.user.id));
      sessionStorage.setItem('userName', response.data.user.name);
      if (response.data.user.email) {
        sessionStorage.setItem('userEmail', response.data.user.email);
      }
      navigate('/parent', { replace: true });
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to verify your account. Please check the code and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1rem', background: 'var(--bg-primary)' }}>
      <section className="card" style={{ maxWidth: '480px', width: '100%', padding: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', color: 'var(--primary-color)', marginBottom: '1.25rem' }}>
          <Fingerprint size={28} />
          <span style={{ fontSize: '1.25rem', fontWeight: 800 }}>CountMe</span>
        </div>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.4rem' }}>Parent portal activation</h1>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
          Verify the email and mobile number provided during your child’s face enrollment. A 6-digit verification code will be sent to your email address.
        </p>

        {error && <div role="alert" style={{ padding: '0.85rem', marginBottom: '1rem', borderRadius: '8px', background: '#FEF2F2', color: '#B91C1C' }}>{error}</div>}
        {message && <div role="status" style={{ padding: '0.85rem', marginBottom: '1rem', borderRadius: '8px', background: '#EFF6FF', color: 'var(--primary-color)' }}>{message}</div>}

        <form onSubmit={codeSent ? activateAccount : requestCode}>
          <label className="input-label">Email address</label>
          <input
            type="email"
            className="input-field"
            required
            maxLength={255}
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={codeSent}
            style={{ marginBottom: '1rem' }}
          />
          <label className="input-label">Mobile phone</label>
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
            disabled={codeSent}
            style={{ marginBottom: '1rem' }}
          />

          {codeSent && (
            <>
              <label className="input-label">Six-digit email verification code</label>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                className="input-field"
                required
                minLength={6}
                maxLength={6}
                pattern="[0-9]{6}"
                placeholder="Enter the 6-digit code sent to your email"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                style={{ marginBottom: '1rem' }}
              />
              <label className="input-label">Create password (new parents only)</label>
              <input
                type="password"
                className="input-field"
                minLength={8}
                maxLength={255}
                autoComplete="new-password"
                placeholder="Existing parent accounts can leave this blank"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                style={{ marginBottom: '1rem' }}
              />
            </>
          )}

          <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%', minHeight: '46px' }}>
            {busy ? <><Loader2 size={18} className="animate-spin" /> Please wait...</> : codeSent ? 'Verify and open parent portal' : <><Mail size={18} /> Send verification email</>}
          </button>
        </form>

        {codeSent && (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={requestCode} style={{ width: '100%', marginTop: '0.75rem', minHeight: '42px' }}>
            Resend code
          </button>
        )}
        <p style={{ marginTop: '1.25rem', textAlign: 'center', fontSize: '0.9rem' }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: 'var(--primary-color)', textDecoration: 'none' }}>
            <ArrowLeft size={16} /> Back to sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
