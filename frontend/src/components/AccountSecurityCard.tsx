import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle, Eye, EyeOff, KeyRound, Loader2, Mail, Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../lib/api';

interface AccountSecurityCardProps {
  initialEmail?: string;
  onEmailUpdated?: (newEmail: string) => void;
}

function extractApiError(error: any, fallback: string): string {
  const fieldErrors = error?.response?.data?.errors;
  if (fieldErrors && typeof fieldErrors === 'object') {
    const first = Object.values(fieldErrors).flat().find((msg) => typeof msg === 'string');
    if (typeof first === 'string' && first.trim()) {
      return first;
    }
  }
  return error?.response?.data?.message || fallback;
}

export default function AccountSecurityCard({ initialEmail, onEmailUpdated }: AccountSecurityCardProps) {
  const [currentEmail, setCurrentEmail] = useState(
    initialEmail || sessionStorage.getItem('userEmail') || ''
  );

  // Email change form state
  const [newEmail, setNewEmail] = useState(initialEmail || sessionStorage.getItem('userEmail') || '');
  const [emailPassword, setEmailPassword] = useState('');
  const [showEmailPassword, setShowEmailPassword] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailSuccess, setEmailSuccess] = useState('');
  const [emailError, setEmailError] = useState('');

  // Password change form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Reset token email trigger state
  const [sendingResetToken, setSendingResetToken] = useState(false);
  const [resetTokenMessage, setResetTokenMessage] = useState('');
  const [resetTokenError, setResetTokenError] = useState('');

  useEffect(() => {
    if (initialEmail && initialEmail !== currentEmail) {
      setCurrentEmail(initialEmail);
      setNewEmail(initialEmail);
    }
  }, [initialEmail]);

  useEffect(() => {
    let active = true;
    api.get('/me')
      .then((res) => {
        if (!active || !res.data?.email) return;
        setCurrentEmail(res.data.email);
        setNewEmail((prev) => prev || res.data.email);
        sessionStorage.setItem('userEmail', res.data.email);
      })
      .catch(() => {
        // Keep cached email if /me cannot be reached right now.
      });
    return () => {
      active = false;
    };
  }, []);

  const handleEmailSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setEmailError('');
    setEmailSuccess('');

    const normalized = newEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setEmailError('Please enter a valid email address.');
      return;
    }
    if (!emailPassword) {
      setEmailError('Please enter your current password to confirm the email change.');
      return;
    }

    setSavingEmail(true);
    try {
      const res = await api.patch('/me/email', {
        email: normalized,
        current_password: emailPassword,
      });
      const savedEmail = res.data?.user?.email || normalized;
      setCurrentEmail(savedEmail);
      setNewEmail(savedEmail);
      setEmailPassword('');
      sessionStorage.setItem('userEmail', savedEmail);
      onEmailUpdated?.(savedEmail);
      setEmailSuccess(res.data?.message || 'Email address updated.');
    } catch (err: any) {
      setEmailError(extractApiError(err, 'Unable to update email address.'));
    } finally {
      setSavingEmail(false);
    }
  };

  const handlePasswordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await api.patch('/me/password', {
        current_password: currentPassword,
        password: newPassword,
        password_confirmation: confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(res.data?.message || 'Your password has been updated.');
    } catch (err: any) {
      setPasswordError(extractApiError(err, 'Unable to update password.'));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSendResetToken = async () => {
    if (!currentEmail) {
      setResetTokenError('No registered email address is available on this account.');
      return;
    }
    setSendingResetToken(true);
    setResetTokenError('');
    setResetTokenMessage('');
    try {
      const res = await api.post('/forgot-password', { email: currentEmail });
      setResetTokenMessage(
        res.data?.message || 'A password reset link and token have been sent to your registered email.'
      );
    } catch (err: any) {
      setResetTokenError(extractApiError(err, 'Unable to send reset token right now.'));
    } finally {
      setSendingResetToken(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Email Update Card */}
      <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Mail size={18} color="var(--primary-color)" /> Email Address
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '0.25rem 0 0' }}>
              Change the email address used to sign in and receive password reset tokens.
            </p>
          </div>
          {currentEmail && (
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', background: '#F1F5F9', padding: '0.3rem 0.7rem', borderRadius: '9999px', fontWeight: 600 }}>
              Current: {currentEmail}
            </span>
          )}
        </div>

        <form onSubmit={handleEmailSubmit} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {emailError && (
            <div role="alert" style={{ padding: '0.8rem 1rem', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#B91C1C', fontSize: '0.875rem', fontWeight: 500 }}>
              {emailError}
            </div>
          )}
          {emailSuccess && (
            <div role="status" style={{ padding: '0.8rem 1rem', borderRadius: '8px', background: '#ECFDF5', border: '1px solid #86EFAC', color: '#166534', fontSize: '0.875rem', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckCircle size={16} /> {emailSuccess}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div>
              <label className="input-label">New Email Address</label>
              <input
                type="email"
                className="input-field"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="name@institution.edu"
                required
              />
            </div>
            <div>
              <label className="input-label">Current Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showEmailPassword ? 'text' : 'password'}
                  className="input-field"
                  style={{ paddingRight: '2.75rem' }}
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  placeholder="Confirm with current password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowEmailPassword(!showEmailPassword)}
                  style={{ position: 'absolute', right: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  aria-label={showEmailPassword ? 'Hide password' : 'Show password'}
                >
                  {showEmailPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <button type="submit" className="btn btn-primary" disabled={savingEmail}>
              {savingEmail ? <><Loader2 size={16} className="animate-spin" /> Updating email...</> : 'Update Email'}
            </button>
          </div>
        </form>
      </section>

      {/* Password Change / Reset Card */}
      <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #E2E8F0' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <KeyRound size={18} color="var(--primary-color)" /> Password &amp; Reset
          </h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '0.25rem 0 0' }}>
            Update your password directly, or email yourself a password reset token.
          </p>
        </div>

        <form onSubmit={handlePasswordSubmit} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {passwordError && (
            <div role="alert" style={{ padding: '0.8rem 1rem', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#B91C1C', fontSize: '0.875rem', fontWeight: 500 }}>
              {passwordError}
            </div>
          )}
          {passwordSuccess && (
            <div role="status" style={{ padding: '0.8rem 1rem', borderRadius: '8px', background: '#ECFDF5', border: '1px solid #86EFAC', color: '#166534', fontSize: '0.875rem', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckCircle size={16} /> {passwordSuccess}
            </div>
          )}

          <div>
            <label className="input-label">Current Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPasswords ? 'text' : 'password'}
                className="input-field"
                style={{ paddingRight: '2.75rem' }}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPasswords(!showPasswords)}
                style={{ position: 'absolute', right: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
              >
                {showPasswords ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            <div>
              <label className="input-label">New Password</label>
              <input
                type={showPasswords ? 'text' : 'password'}
                className="input-field"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                minLength={8}
                required
              />
            </div>
            <div>
              <label className="input-label">Confirm New Password</label>
              <input
                type={showPasswords ? 'text' : 'password'}
                className="input-field"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                minLength={8}
                required
              />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary" disabled={savingPassword}>
              {savingPassword ? <><Loader2 size={16} className="animate-spin" /> Updating password...</> : 'Update Password'}
            </button>
          </div>
        </form>

        <div style={{ padding: '1rem 1.5rem', background: '#F8FAFC', borderTop: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Prefer resetting via email token? Send a reset link and token to <strong>{currentEmail || 'your email'}</strong>.
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSendResetToken}
              disabled={sendingResetToken || !currentEmail}
            >
              {sendingResetToken ? <><Loader2 size={15} className="animate-spin" /> Sending...</> : <><Send size={15} /> Email Reset Token</>}
            </button>
          </div>

          {resetTokenError && (
            <div role="alert" style={{ padding: '0.7rem 0.9rem', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#B91C1C', fontSize: '0.85rem' }}>
              {resetTokenError}
            </div>
          )}
          {resetTokenMessage && (
            <div role="status" style={{ padding: '0.7rem 0.9rem', borderRadius: '8px', background: '#ECFDF5', border: '1px solid #86EFAC', color: '#166534', fontSize: '0.85rem' }}>
              {resetTokenMessage}{' '}
              <Link
                to={`/reset-password?email=${encodeURIComponent(currentEmail)}`}
                style={{ color: '#166534', fontWeight: 700, textDecoration: 'underline' }}
              >
                Open reset password page
              </Link>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
