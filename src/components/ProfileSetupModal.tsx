import React, { useRef, useState } from 'react';
import { Camera, Check, Upload, X } from 'lucide-react';
import { APP_ASSETS, UI_COPY } from '../constants';
import { VALIDATION_LIMITS, type AppLanguage, type AppTheme, type UserProfile } from '../types';
import { AvatarImg } from './AvatarImg';

interface ProfileSetupModalProps {
  lang: AppLanguage;
  theme: AppTheme;
  isFirstSetup: boolean;
  uid: string;
  googlePhotoUrl: string;
  googleDisplayName: string;
  existingProfile: UserProfile | null;
  onSave: (payload: {
    displayName: string;
    username: string;
    avatarUrl: string;
    bio: string;
    lang: AppLanguage;
    theme: AppTheme;
  }) => Promise<void>;
  onSignOut?: () => void;
  onClose?: () => void;
}

export function ProfileSetupModal({
  lang,
  theme,
  isFirstSetup,
  uid,
  googlePhotoUrl,
  googleDisplayName,
  existingProfile,
  onSave,
  onSignOut,
  onClose,
}: ProfileSetupModalProps) {
  const t = UI_COPY[lang];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultUsername =
    existingProfile?.username ||
    `mc_${uid.slice(0, 6).toLowerCase().replace(/[^a-z0-9_]/g, '')}`;

  const [displayName, setDisplayName] = useState(
    existingProfile?.displayName || googleDisplayName || 'MC Member'
  );
  const [username, setUsername] = useState(defaultUsername);
  const [avatarUrl, setAvatarUrl] = useState(
    existingProfile?.avatarUrl || googlePhotoUrl || APP_ASSETS.AVATARS[0]
  );
  const [bio, setBio] = useState(existingProfile?.bio || '');
  const [selectedLang, setSelectedLang] = useState<AppLanguage>(lang);
  const [selectedTheme, setSelectedTheme] = useState<AppTheme>(theme);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        const reader = new FileReader();
        reader.onload = () => {
          img.onload = () => {
            const canvas = document.createElement('canvas');
            const size = 256;
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Canvas unavailable'));
              return;
            }
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            resolve(canvas.toDataURL('image/webp', 0.82));
          };
          img.onerror = () => reject(new Error('Invalid image file'));
          img.src = String(reader.result);
        };
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/upload-avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, dataUrl }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.url) {
        throw new Error(json.error || 'Upload failed');
      }
      setAvatarUrl(json.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = displayName.trim();
    const cleanUsername = username.trim().toLowerCase();

    if (
      trimmedName.length < VALIDATION_LIMITS.DISPLAY_NAME_MIN ||
      trimmedName.length > VALIDATION_LIMITS.DISPLAY_NAME_MAX
    ) {
      setError(
        lang === 'ar'
          ? 'الاسم الظاهر يجب أن يكون بين 1 و 40 حرفاً'
          : 'Display name must be between 1 and 40 characters'
      );
      return;
    }

    if (
      cleanUsername.length < VALIDATION_LIMITS.USERNAME_MIN ||
      cleanUsername.length > VALIDATION_LIMITS.USERNAME_MAX ||
      !VALIDATION_LIMITS.USERNAME_REGEX.test(cleanUsername)
    ) {
      setError(t.usernameHint);
      return;
    }

    setSaving(true);
    try {
      await onSave({
        displayName: trimmedName,
        username: cleanUsername,
        avatarUrl: avatarUrl.trim().slice(0, VALIDATION_LIMITS.AVATAR_URL_MAX),
        bio: bio.trim().slice(0, VALIDATION_LIMITS.BIO_MAX),
        lang: selectedLang,
        theme: selectedTheme,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const avatarChoices = [
    ...(googlePhotoUrl ? [{ label: t.googlePhoto, url: googlePhotoUrl }] : []),
    ...APP_ASSETS.AVATARS.map((url, idx) => ({ label: `Avatar ${idx + 1}`, url })),
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg bg-white dark:bg-[#171C24] border border-slate-200 dark:border-[#262E3D] rounded-2xl p-6 space-y-5 my-auto">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold">
            {isFirstSetup ? t.setupProfileTitle : t.editProfileTitle}
          </h2>
          {!isFirstSetup && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-[#1D232E] text-slate-500"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Avatar Preview + Upload + Studio Presets */}
          <div className="space-y-3">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
              {t.avatarLabel}
            </label>
            <div className="flex items-center gap-4">
              <div className="relative">
                <AvatarImg
                  src={avatarUrl}
                  alt={displayName}
                  fallbackText={displayName}
                  sizeClass="w-16 h-16"
                />
                <span className="absolute -bottom-1 -end-1 w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center">
                  <Camera className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#262E3D] bg-slate-50 dark:bg-[#11151C] hover:bg-slate-100 dark:hover:bg-[#1D232E] text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? '...' : t.uploadPhoto}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
              {avatarChoices.map((choice) => {
                const selected = avatarUrl === choice.url;
                return (
                  <button
                    key={choice.url}
                    type="button"
                    onClick={() => setAvatarUrl(choice.url)}
                    className={`relative rounded-full p-0.5 transition-transform shrink-0 ${
                      selected
                        ? 'ring-2 ring-blue-500 scale-105'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    <AvatarImg src={choice.url} alt={choice.label} sizeClass="w-11 h-11" />
                    {selected && (
                      <span className="absolute -bottom-0.5 -end-0.5 w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.displayNameLabel}
              </label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#11151C] border border-slate-200 dark:border-[#262E3D] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.usernameLabel}
              </label>
              <div className="relative">
                <span className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm">
                  @
                </span>
                <input
                  type="text"
                  required
                  dir="ltr"
                  maxLength={VALIDATION_LIMITS.USERNAME_MAX}
                  value={username}
                  onChange={(e) =>
                    setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                  }
                  className="w-full min-h-[44px] ps-7 pe-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#11151C] border border-slate-200 dark:border-[#262E3D] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">{t.usernameHint}</p>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t.bioLabel}
            </label>
            <input
              type="text"
              maxLength={VALIDATION_LIMITS.BIO_MAX}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={lang === 'ar' ? 'أهلاً بكم في MC Voice' : 'Hello from MC Voice'}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#11151C] border border-slate-200 dark:border-[#262E3D] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {t.languageLabel}
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#11151C]">
                <button
                  type="button"
                  onClick={() => setSelectedLang('ar')}
                  className={`min-h-[36px] text-xs font-medium rounded-lg transition-colors ${
                    selectedLang === 'ar'
                      ? 'bg-white dark:bg-[#1D232E] text-slate-900 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  العربية
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedLang('en')}
                  className={`min-h-[36px] text-xs font-medium rounded-lg transition-colors ${
                    selectedLang === 'en'
                      ? 'bg-white dark:bg-[#1D232E] text-slate-900 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {t.themeLabel}
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#11151C]">
                <button
                  type="button"
                  onClick={() => setSelectedTheme('dark')}
                  className={`min-h-[36px] text-xs font-medium rounded-lg transition-colors ${
                    selectedTheme === 'dark'
                      ? 'bg-white dark:bg-[#1D232E] text-slate-900 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  {t.darkTheme}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTheme('light')}
                  className={`min-h-[36px] text-xs font-medium rounded-lg transition-colors ${
                    selectedTheme === 'light'
                      ? 'bg-white dark:bg-[#1D232E] text-slate-900 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  {t.lightTheme}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="text-sm text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <div>
              {!isFirstSetup && onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                >
                  {t.signOut}
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              {!isFirstSetup && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1D232E]"
                >
                  {t.cancel}
                </button>
              )}
              <button
                type="submit"
                disabled={saving || uploading}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {saving ? t.saving : t.saveProfile}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
