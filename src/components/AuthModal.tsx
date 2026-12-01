import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  User,
  X,
  Github,
} from 'lucide-react';
import { useAuth, type OtpChallengeResponse } from '../context/AuthContext';
import { GoogleLogoMark } from './HandDrawnArt';

type AuthTab = 'google' | 'credentials' | 'otp' | 'github';

export function AuthModal() {
  const {
    authModalOpen,
    closeAuthModal,
    signInWithGoogle,
    signInWithGitHub,
    registerWithCredentials,
    loginWithCredentials,
    sendOtp,
    verifyOtp,
    authError,
  } = useAuth();

  const [tab, setTab] = useState<AuthTab>('google');
  const [credMode, setCredMode] = useState<'login' | 'signup'>('login');

  // Google + optional OTP step
  const [requireGoogleOtp, setRequireGoogleOtp] = useState(false);

  // Credentials state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [requireCredOtp, setRequireCredOtp] = useState(false);

  // OTP state
  const [otpIdentifier, setOtpIdentifier] = useState('');
  const [otpName, setOtpName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [activeChallenge, setActiveChallenge] = useState<OtpChallengeResponse | null>(null);

  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, busy, closeAuthModal]);

  if (!authModalOpen) return null;

  const resetMessages = () => {
    setLocalError(null);
    setSuccessMsg(null);
  };

  const handleGoogleContinue = async () => {
    resetMessages();
    setBusy(true);
    try {
      const ok = await signInWithGoogle();
      if (!ok) return;
      if (requireGoogleOtp) {
        setTab('otp');
        setSuccessMsg('Google login succeeded! Enter your mobile number or email below to complete 6-digit OTP verification.');
      } else {
        closeAuthModal();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      if (credMode === 'signup') {
        const challenge = await registerWithCredentials({
          name,
          email,
          phone: phone.trim() || undefined,
          password,
        });
        setActiveChallenge(challenge);
        setOtpIdentifier(challenge.identifier);
        setOtpCode('');
        setTab('otp');
        setSuccessMsg('Account created! Enter the 6-digit OTP below to verify and sign in.');
      } else {
        const result = await loginWithCredentials({
          email,
          password,
          requireOtp: requireCredOtp,
        });
        if (result.requiresOtp && result.challenge) {
          setActiveChallenge(result.challenge);
          setOtpIdentifier(result.challenge.identifier);
          setOtpCode('');
          setTab('otp');
          setSuccessMsg('Password verified! Enter the 6-digit OTP below to finish signing in.');
        } else {
          closeAuthModal();
        }
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const challenge = await sendOtp({
        identifier: otpIdentifier,
        purpose: 'LOGIN',
        name: otpName.trim() || undefined,
      });
      setActiveChallenge(challenge);
      setOtpCode('');
      setSuccessMsg(`6-digit OTP sent securely to ${challenge.identifier}.`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not send OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      await verifyOtp({
        identifier: activeChallenge?.identifier || otpIdentifier,
        code: otpCode.trim(),
        name: otpName.trim() || name.trim() || undefined,
      });
      setActiveChallenge(null);
      setOtpCode('');
      closeAuthModal();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Invalid OTP code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#100D18]/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Login or Sign Up to Handicraft"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) closeAuthModal();
      }}
    >
      <div className="bg-white dark:bg-[#171224] border border-[#E5DEF0] dark:border-[#32294A] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-[#211B2E] dark:text-[#F5F1FC]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5DEF0] dark:border-[#32294A] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6]">
              Safe Sign In · Google · Password · OTP · GitHub
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
              Welcome to Handicraft
            </h2>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close login window"
            className="p-2 rounded-lg text-[#5A5268] dark:text-[#C7BDD9] hover:bg-[#F3EFFA] dark:hover:bg-[#261F38] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Provider-first login methods */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#F3EFFA] dark:bg-[#231B36] rounded-xl border border-[#E5DEF0] dark:border-[#3A3054]">
            {(
              [
                { id: 'google' as const, label: 'Google', icon: ShieldCheck },
                { id: 'credentials' as const, label: 'Password', icon: Lock },
                { id: 'otp' as const, label: 'Phone / OTP', icon: Smartphone },
                { id: 'github' as const, label: 'GitHub', icon: Github },
              ]
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    resetMessages();
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    tab === item.id
                      ? 'bg-white dark:bg-[#5E43A6] text-[#211B2E] dark:text-white shadow-xs'
                      : 'text-[#5A5268] dark:text-[#C7BDD9] hover:text-[#211B2E] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-6 space-y-4">
          {(localError || authError) && (
            <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-3.5 py-2.5">
              {localError || authError}
            </div>
          )}

          {successMsg && (
            <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3.5 py-2.5 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* TAB 1: PHONE OR EMAIL 6-DIGIT OTP */}
          {tab === 'otp' && (
            <div className="space-y-4">
              {!activeChallenge ? (
                <form onSubmit={handleSendOtp} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="otp-identifier"
                      className="block text-xs font-semibold text-[#211B2E] dark:text-[#F5F1FC] mb-1"
                    >
                      10-Digit Mobile Number or Email
                    </label>
                    <div className="relative">
                      <Smartphone className="w-4 h-4 text-[#5A5268] dark:text-[#B0A4C7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="otp-identifier"
                        type="text"
                        required
                        value={otpIdentifier}
                        onChange={(e) => setOtpIdentifier(e.target.value)}
                        placeholder="e.g. 9876543210 or ananya@gmail.com"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="otp-name"
                      className="block text-xs font-semibold text-[#211B2E] dark:text-[#F5F1FC] mb-1"
                    >
                      Your Name (Optional)
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-[#5A5268] dark:text-[#B0A4C7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="otp-name"
                        type="text"
                        value={otpName}
                        onChange={(e) => setOtpName(e.target.value)}
                        placeholder="e.g. Meena Sharma"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? 'Sending 6-Digit OTP…' : 'Send 6-Digit OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                  <div className="bg-[#F3EFFA] dark:bg-[#231B36] border border-[#D4C7EB] dark:border-[#3E3359] rounded-xl p-3.5 text-xs space-y-1">
                    <p className="font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                      OTP Sent to <span className="font-mono">{activeChallenge.identifier}</span>
                    </p>
                    <p className="text-[#5A5268] dark:text-[#C7BDD9]">
                      Valid for 5 minutes. Enter the 6-digit number below.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="otp-code-input"
                      className="block text-xs font-semibold text-[#211B2E] dark:text-[#F5F1FC] mb-1"
                    >
                      Enter 6-Digit OTP
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#5A5268] dark:text-[#B0A4C7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="otp-code-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6-digit code"
                        className="w-full pl-9 pr-3 py-2.5 text-base font-mono tracking-[0.28em] bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={busy || otpCode.length !== 6}
                      className="flex-1 py-2.5 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] disabled:opacity-60 cursor-pointer"
                    >
                      {busy ? 'Verifying…' : 'Verify OTP & Sign In'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveChallenge(null);
                        setOtpCode('');
                        resetMessages();
                      }}
                      className="px-3 py-2.5 text-xs font-medium border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg hover:bg-[#F3EFFA] dark:hover:bg-[#241D35] cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                </form>
              )}

              <div className="pt-3 border-t border-[#E5DEF0] dark:border-[#2E2642]">
                <button
                  type="button"
                  onClick={() => void handleGoogleContinue()}
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 text-xs font-semibold bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F5F1FC] border border-[#D4C7EB] dark:border-[#433563] rounded-lg hover:bg-[#F3EFFA] dark:hover:bg-[#302747] cursor-pointer"
                >
                  <GoogleLogoMark className="w-4 h-4" />
                  Or Continue with Google in 1 Tap
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: EMAIL & PASSWORD CREDENTIALS */}
          {tab === 'credentials' && (
            <form onSubmit={handleCredentialsSubmit} className="space-y-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                  {credMode === 'login' ? 'Sign In with Email & Password' : 'Create a New Account'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCredMode((m) => (m === 'login' ? 'signup' : 'login'));
                    resetMessages();
                  }}
                  className="text-[#5E43A6] dark:text-[#C4AEFA] font-semibold hover:underline cursor-pointer"
                >
                  {credMode === 'login' ? 'Create Account' : 'Have an account? Sign In'}
                </button>
              </div>

              {credMode === 'signup' && (
                <>
                  <div>
                    <label htmlFor="cred-name" className="block text-xs font-medium mb-1">
                      Full Name
                    </label>
                    <input
                      id="cred-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Ananya Deshmukh"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                    />
                  </div>
                  <div>
                    <label htmlFor="cred-phone" className="block text-xs font-medium mb-1">
                      10-Digit Mobile Number (for OTP)
                    </label>
                    <input
                      id="cred-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. 9876543210"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="cred-email" className="block text-xs font-medium mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#5A5268] dark:text-[#B0A4C7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="cred-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cred-password" className="block text-xs font-medium mb-1">
                  Password (minimum 8 characters)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5A5268] dark:text-[#B0A4C7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="cred-password"
                    type="password"
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                  />
                </div>
              </div>

              {credMode === 'login' && (
                <label className="flex items-center gap-2 text-xs text-[#5A5268] dark:text-[#C7BDD9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireCredOtp}
                    onChange={(e) => setRequireCredOtp(e.target.checked)}
                    className="accent-[#5E43A6]"
                  />
                  Also verify with a 6-digit OTP for extra safety
                </label>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] disabled:opacity-60 cursor-pointer"
              >
                {busy
                  ? 'Please wait…'
                  : credMode === 'signup'
                  ? 'Create Account & Send OTP'
                  : 'Sign In'}
              </button>
            </form>
          )}

          {/* TAB 3: GOOGLE LOGIN + OPTIONAL 2FA OTP */}
          {tab === 'google' && (
            <div className="space-y-4">
              <p className="text-xs text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
                Sign in with your Google account to sync your orders, unlock Seller Studio, or manage
                Admin settings across any phone or computer.
              </p>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F3EFFA] dark:bg-[#231B36] border border-[#E5DEF0] dark:border-[#3A3054] text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireGoogleOtp}
                  onChange={(e) => setRequireGoogleOtp(e.target.checked)}
                  className="mt-0.5 accent-[#5E43A6]"
                />
                <span>
                  <strong className="text-[#211B2E] dark:text-white block">
                    Add 6-digit OTP verification after Google Login
                  </strong>
                  <span className="text-[#5A5268] dark:text-[#C7BDD9]">
                    Extra 2-step check using your Indian mobile number or email.
                  </span>
                </span>
              </label>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleContinue()}
                className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-4 text-sm font-semibold bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F5F1FC] border border-[#D4C7EB] dark:border-[#433563] rounded-xl hover:bg-[#F3EFFA] dark:hover:bg-[#302747] shadow-xs cursor-pointer"
              >
                <GoogleLogoMark className="w-4 h-4" />
                {busy ? 'Opening Google…' : 'Continue with Google'}
              </button>
            </div>
          )}

          {/* TAB 4: GITHUB LOGIN */}
          {tab === 'github' && (
            <div className="space-y-4">
              <p className="text-xs text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
                Continue securely with your GitHub account. Secure account actions may still require
                an additional OTP or role approval.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  resetMessages();
                  setBusy(true);
                  try {
                    const ok = await signInWithGitHub();
                    if (ok) closeAuthModal();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-4 text-sm font-semibold bg-[#211B2E] text-white border border-[#211B2E] rounded-xl hover:bg-[#362F46] shadow-xs cursor-pointer"
              >
                <Github className="w-4 h-4" />
                {busy ? 'Opening GitHub…' : 'Continue with GitHub'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
