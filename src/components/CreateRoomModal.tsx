import React, { useState } from 'react';
import { X } from 'lucide-react';
import { CATEGORY_LABELS, UI_COPY } from '../constants';
import { VALIDATION_LIMITS, type AppLanguage, type RoomCategory } from '../types';

interface CreateRoomModalProps {
  lang: AppLanguage;
  onCreate: (payload: {
    name: string;
    description: string;
    category: RoomCategory;
    iconText: string;
  }) => Promise<void>;
  onClose: () => void;
}

const CATEGORIES: RoomCategory[] = ['general', 'gaming', 'music', 'tech', 'study'];

export function CreateRoomModal({ lang, onCreate, onClose }: CreateRoomModalProps) {
  const t = UI_COPY[lang];
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<RoomCategory>('general');
  const [iconText, setIconText] = useState('MC');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const trimmedIcon = (iconText.trim() || trimmedName.slice(0, 2) || 'MC').slice(
      0,
      VALIDATION_LIMITS.ICON_TEXT_MAX
    );

    if (
      trimmedName.length < VALIDATION_LIMITS.ROOM_NAME_MIN ||
      trimmedName.length > VALIDATION_LIMITS.ROOM_NAME_MAX
    ) {
      setError(
        lang === 'ar'
          ? 'اسم الغرفة يجب أن يكون بين 2 و 48 حرفاً'
          : 'Room name must be between 2 and 48 characters'
      );
      return;
    }

    setSubmitting(true);
    try {
      await onCreate({
        name: trimmedName,
        description: description.trim().slice(0, VALIDATION_LIMITS.ROOM_DESC_MAX),
        category,
        iconText: trimmedIcon,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create room');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-[#171C24] border border-slate-200 dark:border-[#262E3D] rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{t.createRoom}</h2>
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
            <label className="block text-sm font-medium mb-1.5">{t.roomNameLabel}</label>
            <input
              type="text"
              required
              maxLength={VALIDATION_LIMITS.ROOM_NAME_MAX}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (e.target.value.trim().length >= 2) {
                  setIconText(e.target.value.trim().slice(0, 2).toUpperCase());
                }
              }}
              placeholder={lang === 'ar' ? 'مثلاً: مجلس الأصدقاء' : 'e.g. Friends Lounge'}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#11151C] border border-slate-200 dark:border-[#262E3D] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1.5">{t.roomCategoryLabel}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as RoomCategory)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#11151C] border border-slate-200 dark:border-[#262E3D] text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat][lang]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1.5">{t.roomIconLabel}</label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.ICON_TEXT_MAX}
                value={iconText}
                onChange={(e) => setIconText(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#11151C] border border-slate-200 dark:border-[#262E3D] text-sm text-center font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">{t.roomDescLabel}</label>
            <input
              type="text"
              maxLength={VALIDATION_LIMITS.ROOM_DESC_MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'مساحة صوتية ونصية مفتوحة للجميع'
                  : 'Open voice & chat space for everyone'
              }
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
