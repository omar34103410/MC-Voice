import { Globe, Headphones, Mic, MonitorSmartphone, Moon, Sun, UserCheck } from 'lucide-react';
import { APP_ASSETS, UI_COPY } from '../constants';
import type { AppLanguage, AppTheme } from '../types';

interface LoginScreenProps {
  lang: AppLanguage;
  theme: AppTheme;
  signingIn: boolean;
  authError: string | null;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onSignIn: () => void;
}

export function LoginScreen({
  lang,
  theme,
  signingIn,
  authError,
  onToggleLang,
  onToggleTheme,
  onSignIn,
}: LoginScreenProps) {
  const t = UI_COPY[lang];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0E1116] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: Brand — Quiet spacer — Single Utility Controls */}
      <header className="w-full max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8 border-b border-slate-200 dark:border-[#262E3D]">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <img
            src={APP_ASSETS.LOGO}
            alt="MC Voice"
            className="w-9 h-9 rounded-xl object-cover"
          />
          <span className="text-lg font-bold tracking-tight font-display whitespace-nowrap shrink-0">
            {t.appName}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#1D232E] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4" />
            <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t.lightTheme : t.darkTheme}
            className="min-h-[40px] min-w-[40px] p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#1D232E] transition-colors flex items-center justify-center shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Split Hero (Desktop 1440px balanced, Mobile stacked) */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-10 lg:py-16 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold leading-tight tracking-tight text-balance">
              {t.heroTitle}
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              {t.heroSubtitle}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-[#262E3D]">
              <div className="flex items-start gap-2.5 pt-3">
                <Mic className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                <span className="text-sm text-slate-700 dark:text-slate-300">{t.featureVoice}</span>
              </div>
              <div className="flex items-start gap-2.5 pt-3">
                <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                <span className="text-sm text-slate-700 dark:text-slate-300">{t.featureProfile}</span>
              </div>
              <div className="flex items-start gap-2.5 pt-3">
                <MonitorSmartphone className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                <span className="text-sm text-slate-700 dark:text-slate-300">{t.featureCrossDevice}</span>
              </div>
            </div>

            {authError && (
              <div className="text-sm text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
                {authError}
              </div>
            )}

            <div className="pt-2">
              <button
                type="button"
                disabled={signingIn}
                onClick={onSignIn}
                className="w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-3 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Headphones className="w-4 h-4 shrink-0" />
                <span>{signingIn ? t.signingIn : t.signInGoogle}</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 flex items-center">
            <div className="w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-[#262E3D] bg-slate-100 dark:bg-[#171C24] aspect-video">
              <img
                src={APP_ASSETS.COMMUNITY_BANNER}
                alt="MC Voice"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
