import React, { useEffect, useState } from 'react';
import { signInWithPopup, User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Mail,
  Phone,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { UserGender, UserProfileData } from '../types/clip';

export type AccountAuthMode =
  | 'create'
  | 'create-otp'
  | 'login'
  | 'forgot-request'
  | 'forgot-otp'
  | 'forgot-change';

interface AuthModalProps {
  isOpen: boolean;
  canDismiss: boolean;
  signedInUser: User | null;
  existingProfile: UserProfileData | null;
  isUnderageBlocked: boolean;
  onClose: () => void;
  onCompleteOnboarding: (profile: Omit<UserProfileData, 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onServerAuthSuccess: (token: string, user: UserProfileData) => void;
  onMarkUnderage: () => void;
  onSignOut: () => Promise<void>;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  canDismiss,
  signedInUser,
  existingProfile,
  isUnderageBlocked,
  onClose,
  onCompleteOnboarding,
  onServerAuthSuccess,
  onMarkUnderage,
  onSignOut,
}) => {
  const [mode, setMode] = useState<AccountAuthMode>('create');
  const [verifyChannel, setVerifyChannel] = useState<'gmail' | 'phone'>('gmail');

  // Account creation fields
  const [regGmail, setRegGmail] = useState('');
  const [regPhone, setRegPhone] = useState('+1');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regOtp, setRegOtp] = useState('');
  const [regPreviewOtp, setRegPreviewOtp] = useState<string | null>(null);
  const [regDeliveryMsg, setRegDeliveryMsg] = useState<string | null>(null);

  // Personal info fields (used for both new OTP registration and Firebase Google onboarding)
  const [displayName, setDisplayName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [gender, setGender] = useState<UserGender>('');
  const [age, setAge] = useState<string>('');
  const [work, setWork] = useState('');
  const [bio, setBio] = useState('');

  // Login fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Forgot password / Reset fields
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotPreviewOtp, setForgotPreviewOtp] = useState<string | null>(null);
  const [forgotDeliveryMsg, setForgotDeliveryMsg] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (signedInUser) {
      setDisplayName(existingProfile?.displayName || signedInUser.displayName || '');
      setPhoneNumber(existingProfile?.phoneNumber || signedInUser.phoneNumber || '');
      setGender(existingProfile?.gender || '');
      setAge(existingProfile?.age ? String(existingProfile.age) : '');
      setWork(existingProfile?.work || '');
      setBio(existingProfile?.bio || '');
    }
  }, [signedInUser, existingProfile]);

  if (!isOpen) return null;

  const activeRegIdentifier = verifyChannel === 'gmail' ? regGmail.trim() : regPhone.trim();

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    setIsSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In could not be completed.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendRegisterOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    if (!displayName.trim()) {
      setAuthError('Please enter your full name.');
      return;
    }

    const parsedAge = Number(age);
    if (!Number.isFinite(parsedAge) || parsedAge <= 0) {
      setAuthError('Please enter your age in years.');
      return;
    }
    if (parsedAge < 18) {
      onMarkUnderage();
      setAuthError(
        'Access Restricted: Individuals under 18 years old are not allowed to create an account.'
      );
      return;
    }
    if (parsedAge > 120) {
      setAuthError('Enter a valid age between 18 and 120.');
      return;
    }

    if (regPassword.length < 6) {
      setAuthError('Create a password with at least 6 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch('/api/auth/register/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: verifyChannel,
          identifier: activeRegIdentifier,
          displayName: displayName.trim(),
          age: Math.floor(parsedAge),
          password: regPassword,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        identifier?: string;
        deliveryMode?: 'email' | 'sms' | 'preview';
        previewOtp?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setAuthError(data.error || 'Could not send verification OTP.');
        return;
      }

      setRegPreviewOtp(data.previewOtp || null);
      setRegDeliveryMsg(
        data.deliveryMode === 'preview'
          ? `6-digit verification OTP generated for ${data.identifier}.`
          : `6-digit OTP sent to ${data.identifier}.`
      );
      setRegOtp('');
      setMode('create-otp');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to send verification OTP.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyRegisterOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    if (regOtp.trim().length !== 6) {
      setAuthError('Enter the 6-digit OTP code.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch('/api/auth/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: verifyChannel,
          identifier: activeRegIdentifier,
          otpCode: regOtp.trim(),
          password: regPassword,
          displayName: displayName.trim(),
          email: verifyChannel === 'gmail' ? regGmail.trim() : '',
          phoneNumber: verifyChannel === 'phone' ? regPhone.trim() : phoneNumber.trim(),
          gender,
          age: Math.floor(Number(age)),
          work: work.trim(),
          bio: bio.trim(),
        }),
      });
      const data = (await resp.json()) as {
        token?: string;
        user?: UserProfileData;
        error?: string;
      };
      if (!resp.ok || !data.token || !data.user) {
        setAuthError(data.error || 'OTP verification failed. Please check your code.');
        return;
      }

      onServerAuthSuccess(data.token, data.user);
      setRegPassword('');
      setRegConfirmPassword('');
      setRegOtp('');
      setRegPreviewOtp(null);
      onClose();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not verify OTP.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    if (!loginIdentifier.trim()) {
      setAuthError('Enter your Gmail address or phone number (+1...).');
      return;
    }
    if (!loginPassword) {
      setAuthError('Enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: loginIdentifier.trim(),
          password: loginPassword,
        }),
      });
      const data = (await resp.json()) as {
        token?: string;
        user?: UserProfileData;
        error?: string;
      };
      if (!resp.ok || !data.token || !data.user) {
        setAuthError(data.error || 'Incorrect password. Please try again.');
        return;
      }

      onServerAuthSuccess(data.token, data.user);
      setLoginPassword('');
      onClose();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to log in right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    const target = forgotIdentifier.trim() || loginIdentifier.trim();
    if (!target) {
      setAuthError('Enter the Gmail or phone number associated with your account.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch('/api/auth/forgot/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: target }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        identifier?: string;
        deliveryMode?: 'email' | 'sms' | 'preview';
        previewOtp?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        setAuthError(data.error || 'Could not send reset OTP.');
        return;
      }

      setForgotIdentifier(data.identifier || target);
      setForgotPreviewOtp(data.previewOtp || null);
      setForgotDeliveryMsg(
        data.deliveryMode === 'preview'
          ? `6-digit reset OTP generated for ${data.identifier || target}.`
          : `6-digit reset OTP sent to ${data.identifier || target}.`
      );
      setForgotOtp('');
      setMode('forgot-otp');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to send reset OTP.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    if (forgotOtp.trim().length !== 6) {
      setAuthError('Enter the 6-digit OTP verification code.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch('/api/auth/forgot/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: forgotIdentifier.trim(),
          otpCode: forgotOtp.trim(),
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        resetToken?: string;
        error?: string;
      };
      if (!resp.ok || !data.resetToken) {
        setAuthError(data.error || 'Incorrect OTP code. Please try again.');
        return;
      }

      setResetToken(data.resetToken);
      setNewPassword('');
      setConfirmNewPassword('');
      setMode('forgot-change');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not verify reset OTP.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    if (newPassword.length < 6) {
      setAuthError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const resp = await fetch('/api/auth/forgot/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resetToken,
          newPassword,
        }),
      });
      const data = (await resp.json()) as {
        token?: string;
        user?: UserProfileData;
        error?: string;
      };
      if (!resp.ok || !data.token || !data.user) {
        setAuthError(data.error || 'Could not update password.');
        return;
      }

      onServerAuthSuccess(data.token, data.user);
      setNewPassword('');
      setConfirmNewPassword('');
      setResetToken('');
      setAuthSuccess('Your password has been changed and your account is signed in.');
      onClose();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Password update failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);

    if (!displayName.trim()) {
      setProfileError('Please enter your name.');
      return;
    }

    const parsedAge = Number(age);
    if (!Number.isFinite(parsedAge) || parsedAge <= 0) {
      setProfileError('Please enter your age in years.');
      return;
    }
    if (parsedAge < 18) {
      onMarkUnderage();
      setProfileError(
        'Access Restricted: Individuals under 18 years old are not permitted to use ClipForge Studio.'
      );
      return;
    }
    if (parsedAge > 120) {
      setProfileError('Enter a valid age between 18 and 120.');
      return;
    }

    setIsSavingProfile(true);
    try {
      await onCompleteOnboarding({
        displayName: displayName.trim(),
        email: signedInUser?.email || '',
        phoneNumber: phoneNumber.trim() || signedInUser?.phoneNumber || '',
        gender,
        age: Math.floor(parsedAge),
        bio: bio.trim(),
        work: work.trim(),
      });
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Could not save your profile details.'
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const switchMode = (nextMode: AccountAuthMode) => {
    setMode(nextMode);
    setAuthError(null);
    setAuthSuccess(null);
  };

  const headerTitle = isUnderageBlocked
    ? '18+ Age Restriction'
    : signedInUser
    ? 'Complete Creator Profile (18+)'
    : mode === 'create'
    ? 'Create Your Account'
    : mode === 'create-otp'
    ? 'Verify OTP Code'
    : mode === 'login'
    ? 'Log In to ClipForge Studio'
    : mode === 'forgot-request'
    ? 'Forgot Your Password?'
    : mode === 'forgot-otp'
    ? 'Verify Reset OTP'
    : 'Change Password';

  const headerSubtitle = isUnderageBlocked
    ? 'ClipForge Studio is strictly limited to creators aged 18 and older.'
    : signedInUser
    ? 'Verify your age (18+) and profile details to unlock clipping, AI animation, and history.'
    : mode === 'create'
    ? 'Verify your Gmail or phone number via OTP, set a password, and save your 18+ creator info.'
    : mode === 'create-otp'
    ? 'Enter the 6-digit OTP code to verify your contact and finish creating your account.'
    : mode === 'login'
    ? 'Sign in with your verified Gmail or phone number and your account password.'
    : mode === 'forgot-request'
    ? 'Receive a 6-digit OTP on your Gmail or phone number to reset your password.'
    : mode === 'forgot-otp'
    ? 'Confirm the 6-digit OTP before setting a new password.'
    : 'Create a new password to replace your old account password.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 overflow-y-auto"
    >
      <div className="max-w-lg w-full rounded-2xl bg-[#13161D] border border-white/[0.12] p-6 space-y-5 my-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="auth-modal-title" className="font-display text-lg font-bold text-[#F4F5F7]">
              {headerTitle}
            </h2>
            <p className="text-xs text-[#8B93A7] mt-1">{headerSubtitle}</p>
          </div>
          {canDismiss && !isUnderageBlocked && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="p-1.5 rounded-lg text-[#8B93A7] hover:text-white hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {isUnderageBlocked ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-start gap-3 text-xs text-rose-200 leading-relaxed">
              <Lock className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-rose-100 mb-1">
                  Under-18 Access Not Allowed
                </div>
                Our platform policy strictly requires creators to be at least 18 years old. Under-18 individuals cannot create an account or access ClipForge Studio.
              </div>
            </div>
            {signedInUser && (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.1] text-xs font-semibold text-[#F4F5F7] cursor-pointer"
              >
                Sign Out
              </button>
            )}
          </div>
        ) : signedInUser ? (
          /* Signed in via Firebase Google, needs 18+ age & profile completion */
          <form onSubmit={(e) => void handleProfileSubmit(e)} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                  Age (18+ Required) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="18+"
                  className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+1 555 000 0000"
                  className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                  Gender
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as UserGender)}
                  className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-2.5 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="">Select</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="non-binary">Non-binary</option>
                  <option value="prefer-not-to-say">Prefer not to say</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                Work / Creator Role
              </label>
              <input
                type="text"
                value={work}
                onChange={(e) => setWork(e.target.value)}
                placeholder="e.g. Video Editor, Educator, Founder"
                className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                Bio
              </label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell us what kind of videos you create..."
                className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7] resize-none"
              />
            </div>

            {profileError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 flex items-start gap-2 text-xs text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{profileError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSavingProfile}
              className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSavingProfile ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving Profile...</span>
                </>
              ) : (
                <span>Save &amp; Enter Studio</span>
              )}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Explicit Log In / Create Account Switcher Banner */}
            {(mode === 'create' || mode === 'create-otp') && (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0B0D11] border border-white/[0.08] px-3.5 py-2.5">
                <span className="text-xs text-[#9BA3B8]">Already have an account?</span>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="px-3.5 py-1.5 rounded-lg bg-[#1B1F29] hover:bg-[#2563EB] text-xs font-semibold text-[#F4F5F7] hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Log In</span>
                </button>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0B0D11] border border-white/[0.08] px-3.5 py-2.5">
                <span className="text-xs text-[#9BA3B8]">New to ClipForge Studio?</span>
                <button
                  type="button"
                  onClick={() => switchMode('create')}
                  className="px-3.5 py-1.5 rounded-lg bg-[#1B1F29] hover:bg-[#2563EB] text-xs font-semibold text-[#F4F5F7] hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create Account</span>
                </button>
              </div>
            )}

            {mode === 'create' && (
              <form onSubmit={(e) => void handleSendRegisterOtp(e)} className="space-y-3">
                {/* Verification channel selector */}
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B0D11] rounded-xl border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyChannel('gmail');
                      setAuthError(null);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      verifyChannel === 'gmail'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Verify with Gmail</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyChannel('phone');
                      setAuthError(null);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      verifyChannel === 'phone'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#8B93A7] hover:text-[#F4F5F7]'
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Verify with Phone</span>
                  </button>
                </div>

                {verifyChannel === 'gmail' ? (
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Gmail Address (OTP Verification) *
                    </label>
                    <input
                      type="email"
                      required
                      value={regGmail}
                      onChange={(e) => setRegGmail(e.target.value)}
                      placeholder="yourname@gmail.com"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Phone Number (OTP Verification, with country code) *
                    </label>
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="+15551234567"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Age (18+ Required) *
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={120}
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="18+"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Gender
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as UserGender)}
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-2.5 py-2 text-xs text-[#F4F5F7]"
                    >
                      <option value="">Select gender</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="non-binary">Non-binary</option>
                      <option value="prefer-not-to-say">Prefer not to say</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Work / Profession
                    </label>
                    <input
                      type="text"
                      value={work}
                      onChange={(e) => setWork(e.target.value)}
                      placeholder="e.g. Video Editor"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
                    />
                  </div>
                </div>

                {verifyChannel === 'gmail' && (
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Phone Number (Optional)
                    </label>
                    <input
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+15551234567"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                    Bio
                  </label>
                  <input
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Short bio about your content or studio..."
                    className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Create Password *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Confirm Password *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-lg bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2 text-xs text-[#F4F5F7]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Sending OTP...</span>
                    </>
                  ) : (
                    <span>Send OTP &amp; Verify Contact</span>
                  )}
                </button>
              </form>
            )}

            {mode === 'create-otp' && (
              <form onSubmit={(e) => void handleVerifyRegisterOtp(e)} className="space-y-3.5">
                {regDeliveryMsg && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 text-xs text-emerald-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{regDeliveryMsg}</span>
                    </div>
                    {regPreviewOtp && (
                      <div className="font-mono text-[11px] text-amber-200 pt-1">
                        Preview OTP Code: <span className="font-bold tracking-widest">{regPreviewOtp}</span>{' '}
                        (configure SMTP / Twilio in Secrets for live email or SMS)
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#A3ACBE] mb-1.5">
                    Enter 6-Digit OTP Verification Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={regOtp}
                    onChange={(e) => setRegOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-4 py-3 text-base font-mono tracking-[0.35em] text-center text-[#F4F5F7]"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => switchMode('create')}
                    className="px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/[0.1] text-xs font-medium text-[#A3ACBE] hover:text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Edit Info</span>
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || regOtp.trim().length !== 6}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Creating Account...</span>
                      </>
                    ) : (
                      <span>Verify OTP &amp; Create Account</span>
                    )}
                  </button>
                </div>
              </form>
            )}

            {mode === 'login' && (
              <div className="space-y-3">
                <form onSubmit={(e) => void handlePasswordLogin(e)} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Gmail or Phone Number
                    </label>
                    <input
                      type="text"
                      required
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder="yourname@gmail.com or +15551234567"
                      className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-xs text-[#F4F5F7]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-xs text-[#F4F5F7]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <span>Log In</span>
                    )}
                  </button>
                </form>

                {/* Forgot your password? button beneath password login */}
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotIdentifier(loginIdentifier.trim());
                      setForgotPreviewOtp(null);
                      setForgotDeliveryMsg(null);
                      switchMode('forgot-request');
                    }}
                    className="text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] underline underline-offset-2 cursor-pointer"
                  >
                    Forgot your password?
                  </button>
                </div>
              </div>
            )}

            {mode === 'forgot-request' && (
              <form onSubmit={(e) => void handleSendForgotOtp(e)} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                    Gmail or Phone Number you are trying to log in with
                  </label>
                  <input
                    type="text"
                    required
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(e.target.value)}
                    placeholder="yourname@gmail.com or +15551234567"
                    className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-xs text-[#F4F5F7]"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/[0.1] text-xs font-medium text-[#A3ACBE] hover:text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Sending OTP...</span>
                      </>
                    ) : (
                      <span>Send Reset OTP</span>
                    )}
                  </button>
                </div>
              </form>
            )}

            {mode === 'forgot-otp' && (
              <form onSubmit={(e) => void handleVerifyForgotOtp(e)} className="space-y-3.5">
                {forgotDeliveryMsg && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 text-xs text-emerald-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{forgotDeliveryMsg}</span>
                    </div>
                    {forgotPreviewOtp && (
                      <div className="font-mono text-[11px] text-amber-200 pt-1">
                        Preview OTP Code:{' '}
                        <span className="font-bold tracking-widest">{forgotPreviewOtp}</span>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#A3ACBE] mb-1.5">
                    Enter 6-Digit Reset OTP Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-4 py-3 text-base font-mono tracking-[0.35em] text-center text-[#F4F5F7]"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => switchMode('forgot-request')}
                    className="px-3.5 py-2.5 rounded-xl bg-[#0B0D11] border border-white/[0.1] text-xs font-medium text-[#A3ACBE] hover:text-[#F4F5F7] cursor-pointer"
                  >
                    Resend / Change
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || forgotOtp.trim().length !== 6}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying OTP...</span>
                      </>
                    ) : (
                      <span>Verify OTP &amp; Continue</span>
                    )}
                  </button>
                </div>
              </form>
            )}

            {mode === 'forgot-change' && (
              <form onSubmit={(e) => void handleChangePasswordSubmit(e)} className="space-y-3.5">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 flex items-center gap-2 text-xs text-emerald-200">
                  <KeyRound className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>OTP verified! Set your new password below.</span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                    New Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-xs text-[#F4F5F7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A3ACBE] mb-1">
                    Confirm New Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-xs text-[#F4F5F7]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Updating Password...</span>
                    </>
                  ) : (
                    <span>Change Password &amp; Sign In</span>
                  )}
                </button>
              </form>
            )}

            {authError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 flex items-start gap-2 text-xs text-rose-300 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            {authSuccess && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 flex items-start gap-2 text-xs text-emerald-300 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authSuccess}</span>
              </div>
            )}

            {(mode === 'create' || mode === 'login') && (
              <div className="pt-2 space-y-2.5 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={isSubmitting}
                  className="w-full py-2 px-4 rounded-xl bg-[#0B0D11] hover:bg-[#1B1F29] border border-white/[0.1] text-[#F4F5F7] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <svg className="w-4 h-4" viewBox="0 0 48 48">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                  <span>Or continue with Google</span>
                </button>
              </div>
            )}

            <div className="pt-1 flex items-center gap-2 text-[11px] text-[#8B93A7]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
              <span>18+ only · Verified accounts store your profile and clip history securely.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
