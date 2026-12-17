import React, { useState } from 'react';
import { Hash, Volume2, X } from 'lucide-react';
import { UI_COPY } from '../constants';
import { VALIDATION_LIMITS, type AppLanguage, type ChannelType } from '../types';

interface CreateChannelModalProps {
  lang: AppLanguage;
  onCreate: (payload: { name: string; type: ChannelType }) => Promise<void>;
  onClose: () => void;
}

export function CreateChannelModal({ lang, onCreate, onClose }: CreateChannelModalProps) {
  const t = UI_COPY[lang];
  const [name, setName] = useState('');
  const [type, setType] = useState<ChannelType>('voice');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (
      trimmed.length < VALIDATION_LIMITS.CHANNEL_NAME_MIN ||
      trimmed.length > VALIDATION_LIMITS.CHANNEL_NAME_MAX
    ) {
      setError(
        lang === 'ar'
          ? 'اسم القناة يجب أن يكون بين 1 و 40 حرفاً'
          : 'Channel name must be between 1 and 40 characters'
      );
      return;
    }

    setSubmitting(true);
    try {
      await onCreate({ name: trimmed, type });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create channel');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#171C24] border border-slate-200 dark:border-[#262E3D] rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{t.createChannel}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-[#1D232E] text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-2">{t.channelTypeLabel}</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setType('voice')}
                className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                  type === 'voice'
                    ? 'border-blue-500 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                    : 'border-slate-200 dark:border-[#262E3D] text-slate-600 dark:text-slate-300'
                }`}
              >
                <Volume2 className="w-4 h-4" />
                <span>{t.voiceType}</span>
              </button>
              <button
                type="button"
                onClick={() => setType('text')}
                className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                  type === 'text'
                    ? 'border-blue-500 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                    : 'border-slate-200 dark:border-[#262E3D] text-slate-600 dark:text-slate-300'
                }`}
              >
                <Hash className="w-4 h-4" />
                <span>{t.textType}</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">{t.channelNameLabel}</label>
            <input
              type="text"
              required
              maxLength={VALIDATION_LIMITS.CHANNEL_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={lang === 'ar' ? 'مثلاً: جلسة السهرة' : 'e.g. Evening Lounge'}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#11151C] border border-slate-200 dark:border-[#262E3D] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3.5 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1D232E]"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {submitting ? '...' : t.create}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
