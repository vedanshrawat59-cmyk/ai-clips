import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { UserGender, UserProfileData } from '../types/clip';

interface ProfileViewProps {
  user: User | null;
  profile: UserProfileData | null;
  clippingCount: number;
  animationCount: number;
  onSaveProfile: (data: Omit<UserProfileData, 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onOpenAuthModal: () => void;
  onSignOut: () => Promise<void>;
  onMarkUnderage: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  profile,
  clippingCount,
  animationCount,
  onSaveProfile,
  onOpenAuthModal,
  onSignOut,
  onMarkUnderage,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [gender, setGender] = useState<UserGender>('');
  const [age, setAge] = useState<string>('');
  const [work, setWork] = useState('');
  const [bio, setBio] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName || user?.displayName || '');
    setEmail(profile?.email || user?.email || '');
    setPhoneNumber(profile?.phoneNumber || user?.phoneNumber || '');
    setGender(profile?.gender || '');
    setAge(profile?.age ? String(profile.age) : '');
    setWork(profile?.work || '');
    setBio(profile?.bio || '');
  }, [profile, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);

    if (!displayName.trim()) {
      setStatus({ type: 'error', message: 'Full name is required.' });
      return;
    }

    const parsedAge = Number(age);
    if (!Number.isFinite(parsedAge) || parsedAge <= 0) {
      setStatus({ type: 'error', message: 'Please enter your age.' });
      return;
    }
    if (parsedAge < 18) {
      onMarkUnderage();
      setStatus({
        type: 'error',
        message: 'Under-18 individuals are not allowed to use ClipForge Studio.',
      });
      return;
    }
    if (parsedAge > 120) {
      setStatus({ type: 'error', message: 'Enter a valid age between 18 and 120.' });
      return;
    }

    setIsSaving(true);
    try {
      await onSaveProfile({
        displayName: displayName.trim(),
        email: email.trim(),
        phoneNumber: phoneNumber.trim(),
        gender,
        age: Math.floor(parsedAge),
        bio: bio.trim(),
        work: work.trim(),
      });
      setStatus({
        type: 'success',
        message: 'Profile details saved.',
      });
    } catch (err) {
      setStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not save profile.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto px-6 py-8 bg-[#0B0D11]">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
          <div>
            <h1 className="font-display text-xl font-bold text-[#F4F5F7]">
              Creator Profile
            </h1>
            <p className="text-sm text-[#8B93A7] mt-1">
              Manage your personal creator details, contact number, and verified 18+ account info.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="px-3.5 py-2 rounded-lg bg-[#13161D] hover:bg-[#1B1F29] border border-white/[0.08] text-xs font-medium text-[#A3ACBE] hover:text-[#F4F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In (Google / Phone)</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-[#13161D] border border-white/[0.08] p-4">
            <div className="text-xs text-[#8B93A7]">Account Verification</div>
            <div className="mt-1.5 text-sm font-semibold text-[#F4F5F7] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#60A5FA]" />
              <span>
                {user
                  ? user.phoneNumber
                    ? 'Phone Verified (18+)'
                    : 'Google Verified (18+)'
                  : 'Local Mode (Sign in to sync)'}
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-[#13161D] border border-white/[0.08] p-4">
            <div className="text-xs text-[#8B93A7]">Clipping Projects</div>
            <div className="mt-1.5 text-lg font-mono font-bold text-[#F4F5F7] tabular-nums">
              {clippingCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#13161D] border border-white/[0.08] p-4">
            <div className="text-xs text-[#8B93A7]">AI Animation Projects</div>
            <div className="mt-1.5 text-lg font-mono font-bold text-[#F4F5F7] tabular-nums">
              {animationCount}
            </div>
          </div>
        </div>

        {!user && (
          <div className="rounded-xl bg-[#13161D] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#9BA3B8]">
              Sign in with Google or Phone Number to sync your profile and project history across devices, or save your 18+ details locally below.
            </div>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="px-3.5 py-2 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In Now
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-2xl bg-[#13161D] border border-white/[0.08] p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-name"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7] mb-1.5"
              >
                <UserIcon className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>Full Name *</span>
              </label>
              <input
                id="profile-name"
                type="text"
                required
                maxLength={120}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your full name"
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-phone"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7] mb-1.5"
              >
                <Phone className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>Phone Number</span>
              </label>
              <input
                id="profile-phone"
                type="tel"
                maxLength={30}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+1 555 234 5678"
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm font-mono text-[#F4F5F7]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-gender"
                className="block text-xs font-semibold text-[#F4F5F7] mb-1.5"
              >
                Gender
              </label>
              <select
                id="profile-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as UserGender)}
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3 py-2.5 text-sm text-[#F4F5F7]"
              >
                <option value="">Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="non-binary">Non-binary</option>
                <option value="prefer-not-to-say">Prefer not to say</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-age"
                className="block text-xs font-semibold text-[#F4F5F7] mb-1.5"
              >
                Age (Minimum 18 Required) *
              </label>
              <input
                id="profile-age"
                type="number"
                required
                min={1}
                max={120}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="18+"
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm font-mono text-[#F4F5F7] tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="profile-work"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7] mb-1.5"
              >
                <Briefcase className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>Work / Profession</span>
              </label>
              <input
                id="profile-work"
                type="text"
                maxLength={120}
                value={work}
                onChange={(e) => setWork(e.target.value)}
                placeholder="e.g. Content Creator, Motion Designer, Marketer"
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-email"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7] mb-1.5"
              >
                <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>Email Address</span>
              </label>
              <input
                id="profile-email"
                type="email"
                maxLength={200}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-bio"
              className="block text-xs font-semibold text-[#F4F5F7] mb-1.5"
            >
              Bio
            </label>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={500}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Share a brief bio about your channel, style, or studio projects..."
              className="w-full rounded-xl bg-[#0B0D11] border border-white/[0.1] focus:border-[#3B82F6] focus:outline-none px-3.5 py-2.5 text-sm text-[#F4F5F7] resize-none"
            />
          </div>

          {status && (
            <div
              className={`rounded-xl p-3 flex items-center gap-2 text-xs ${
                status.type === 'success'
                  ? 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-300'
                  : 'bg-rose-500/10 border border-rose-500/25 text-rose-300'
              }`}
            >
              {status.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{status.message}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
            <span className="text-xs text-[#8B93A7]">
              ClipForge Studio strictly enforces a minimum age of 18 years.
            </span>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#3B82F6] text-xs font-semibold text-white inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save Profile</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
};
