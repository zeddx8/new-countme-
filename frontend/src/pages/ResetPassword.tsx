import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Fingerprint, KeyRound, Loader2, Lock, Mail } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../lib/api';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const trimmedEmail = email.trim();
  const trimmedToken = token.trim();
  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);
  const passwordsMatch = password === passwordConfirmation;
  const isFormValid = isValidEmail && trimmedToken.length > 0 && password.length >= 8 && passwordsMatch;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isValidEmail) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!trimmedToken) {
      setError('Please enter the reset token sent to your email.');
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (!passwordsMatch) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await api.post('/reset-password', {
        email: trimmedEmail,
        token: trimmedToken,
        password,
        password_confirmation: passwordConfirmation,
      });
      setSuccessMessage(
        response.data?.message || 'Your password has been reset. You can now sign in with your new password.'
      );
      setPassword('');
      setPasswordConfirmation('');
    } catch (err: any) {
      const fieldErrors = err.response?.data?.errors;
      const firstFieldError =
        fieldErrors && typeof fieldErrors === 'object'
          ? Object.values(fieldErrors).flat().find((msg) => typeof msg === 'string')
          : null;

      setError(
        (firstFieldError as string) ||
          err.response?.data?.message ||
          'Unable to reset password. Verify your token and try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1rem', background: 'var(--bg-primary, var(--background-color))' }}>
      <section className="card" style={{ maxWidth: '460px', width: '100%', padding: '2rem', background: '#FFFFFF', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', color: 'var(--primary-color)', marginBottom: '1.25rem' }}>
          <Fingerprint size={28} />
          <span style={{ fontSize: '1.25rem', fontWeight: 800 }}>CountMe</span>
        </div>

        <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--primary-color)', marginBottom: '0.4rem' }}>
          Reset your password
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.925rem', marginBottom: '1.5rem' }}>
          Enter the reset token from your email along with your new password.
        </p>

        {error && (
          <div role="alert" style={{ padding: '0.85rem', marginBottom: '1rem', borderRadius: 'var(--radius-md)', background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#B91C1C', fontSize: '0.875rem', fontWeight: 500 }}>
            {error}
          </div>
        )}

        {successMessage ? (
          <div role="status" style={{ padding: '1rem', marginBottom: '1.25rem', borderRadius: 'var(--radius-md)', background: '#ECFDF5', border: '1px solid #86EFAC', color: '#166534', fontSize: '0.9rem', fontWeight: 500 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <p>{successMessage}</p>
                <p style={{ marginTop: '0.75rem' }}>
                  <Link to="/" className="btn btn-primary" style={{ display: 'inline-flex' }}>
                    Go to sign in
                  </Link>
                </p>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <label className="input-label">Email Address</label>
              <div style={{ position: 'relative' }}>
                <div style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }}>
                  <Mail size={18} />
                </div>
                <input
                  type="email"
                  className="input-field"
                  style={{ paddingLeft: '2.75rem' }}
                  placeholder="you@countme.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="input-label">Reset Token</label>
              <div style={{ position: 'relative' }}>
                <div style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }}>
                  <KeyRound size={18} />
                </div>
                <input
                  type="text"
                  className="input-field"
                  style={{ paddingLeft: '2.75rem', fontFamily: 'var(--font-data)' }}
                  placeholder="Paste the token from your email"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="input-label">New Password</label>
              <div style={{ position: 'relative' }}>
                <div style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }}>
                  <Lock size={18} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="input-field"
                  style={{ paddingLeft: '2.75rem', paddingRight: '2.75rem' }}
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {password.length > 0 && password.length < 8 && (
                <p style={{ color: 'var(--error-color)', fontSize: '0.8rem', marginTop: '0.25rem' }}>
                  Password must be at least 8 characters.
                </p>
              )}
            </div>

            <div>
              <label className="input-label">Confirm New Password</label>
              <div style={{ position: 'relative' }}>
                <div style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }}>
                  <Lock size={18} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="input-field"
                  style={{ paddingLeft: '2.75rem' }}
                  placeholder="Re-enter your new password"
                  value={passwordConfirmation}
                  onChange={(e) => setPasswordConfirmation(e.target.value)}
                  required
                />
              </div>
              {passwordConfirmation.length > 0 && !passwordsMatch && (
                <p style={{ color: 'var(--error-color)', fontSize: '0.8rem', marginTop: '0.25rem' }}>
                  Passwords do not match.
                </p>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isLoading || !isFormValid}
              style={{ width: '100%', minHeight: '46px', marginTop: '0.25rem' }}
            >
              {isLoading ? (
                <>
                  <Loader2 size={18} className="animate-spin" /> Updating password...
                </>
              ) : (
                'Reset Password'
              )}
            </button>
          </form>
        )}

        <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.875rem' }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--primary-color)', textDecoration: 'none', fontWeight: 600 }}>
            <ArrowLeft size={15} /> Back to sign in
          </Link>
          <Link to="/forgot-password" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontWeight: 600 }}>
            Request new token
          </Link>
        </div>
      </section>
    </main>
  );
}
