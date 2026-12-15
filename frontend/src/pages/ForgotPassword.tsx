import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Fingerprint, Loader2, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../lib/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const trimmedEmail = email.trim();
  const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!isValidEmail) {
      setError('Please enter a valid email address.');
      return;
    }

    setIsLoading(true);
    try {
      const response = await api.post('/forgot-password', { email: trimmedEmail });
      setSuccessMessage(
        response.data?.message ||
          'If an account exists for that email address, a password reset link and token have been sent.'
      );
    } catch (err: any) {
      if (err.response?.status === 429) {
        setError('Too many reset requests. Please wait a minute and try again.');
      } else if (err.response?.data?.message) {
        setError(err.response.data.message);
      } else {
        setError('Unable to send reset email right now. Please try again later.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1rem', background: 'var(--bg-primary, var(--background-color))' }}>
      <section className="card" style={{ maxWidth: '440px', width: '100%', padding: '2rem', background: '#FFFFFF', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', color: 'var(--primary-color)', marginBottom: '1.25rem' }}>
          <Fingerprint size={28} />
          <span style={{ fontSize: '1.25rem', fontWeight: 800 }}>CountMe</span>
        </div>

        <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--primary-color)', marginBottom: '0.4rem' }}>
          Forgot your password?
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.925rem', marginBottom: '1.5rem' }}>
          Enter your registered email address and we will send you a password reset token and link.
        </p>

        {error && (
          <div role="alert" style={{ padding: '0.85rem', marginBottom: '1rem', borderRadius: 'var(--radius-md)', background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#B91C1C', fontSize: '0.875rem', fontWeight: 500 }}>
            {error}
          </div>
        )}

        {successMessage && (
          <div role="status" style={{ padding: '0.9rem', marginBottom: '1.25rem', borderRadius: 'var(--radius-md)', background: '#ECFDF5', border: '1px solid #86EFAC', color: '#166534', fontSize: '0.875rem', fontWeight: 500 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <p>{successMessage}</p>
                <p style={{ marginTop: '0.6rem' }}>
                  <Link
                    to={`/reset-password?email=${encodeURIComponent(trimmedEmail)}`}
                    style={{ color: '#166534', fontWeight: 700, textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                  >
                    Enter your reset token <ArrowRight size={14} />
                  </Link>
                </p>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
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
                autoFocus
              />
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={isLoading || !isValidEmail}
            style={{ width: '100%', minHeight: '46px' }}
          >
            {isLoading ? (
              <>
                <Loader2 size={18} className="animate-spin" /> Sending reset token...
              </>
            ) : (
              <>
                Send Reset Token <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.875rem' }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--primary-color)', textDecoration: 'none', fontWeight: 600 }}>
            <ArrowLeft size={15} /> Back to sign in
          </Link>
          <Link to="/reset-password" style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontWeight: 600 }}>
            Already have a token?
          </Link>
        </div>
      </section>
    </main>
  );
}
