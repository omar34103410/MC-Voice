import { useMemo, useState } from 'react';
import { Ban, CheckCircle2, Search, Shield, Trash2, X } from 'lucide-react';
import { UI_COPY } from '../constants';
import type { AppLanguage, BanRecord, Room, UserProfile } from '../types';
import { AvatarImg } from './AvatarImg';

type AdminTab = 'accounts' | 'banned' | 'rooms';

interface AdminPanelModalProps {
  lang: AppLanguage;
  currentUid: string;
  rooms: Room[];
  profiles: UserProfile[];
  adminUidSet: Set<string>;
  bansMap: Map<string, BanRecord>;
  onDeleteRoom: (roomId: string) => Promise<void>;
  onToggleAdmin: (targetUid: string, makeAdmin: boolean) => Promise<void>;
  onBanUser: (targetUid: string, reason: string) => Promise<void>;
  onUnbanUser: (targetUid: string) => Promise<void>;
  onClose: () => void;
}

export function AdminPanelModal({
  lang,
  currentUid,
  rooms,
  profiles,
  adminUidSet,
  bansMap,
  onDeleteRoom,
  onToggleAdmin,
  onBanUser,
  onUnbanUser,
  onClose,
}: AdminPanelModalProps) {
  const t = UI_COPY[lang];
  const [tab, setTab] = useState<AdminTab>('accounts');
  const [searchQuery, setSearchQuery] = useState('');
  const [banTargetUid, setBanTargetUid] = useState<string | null>(null);
  const [banReason, setBanReason] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (tab === 'banned' && !bansMap.has(p.uid)) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q)
      );
    });
  }, [profiles, bansMap, tab, searchQuery]);

  const handleConfirmBan = async (targetUid: string) => {
    setBusyUid(targetUid);
    try {
      await onBanUser(targetUid, banReason.trim());
      setBanTargetUid(null);
      setBanReason('');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[88vh] bg-white dark:bg-[#1E1F24] border border-slate-200 dark:border-[#2C2D33] rounded-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#2C2D33] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#5865F2]" />
            <h2 className="text-base font-bold">{t.adminPanel}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs & Search */}
        <div className="px-5 pt-3 pb-3 border-b border-slate-200 dark:border-[#2C2D33] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#121214] self-start">
            <button
              type="button"
              onClick={() => setTab('accounts')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                tab === 'accounts'
                  ? 'bg-white dark:bg-[#242428] text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              {t.allAccountsTab} · {profiles.length}
            </button>
            <button
              type="button"
              onClick={() => setTab('banned')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                tab === 'banned'
                  ? 'bg-white dark:bg-[#242428] text-[#F23F43]'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              {t.bannedAccountsTab} · {bansMap.size}
            </button>
            <button
              type="button"
              onClick={() => setTab('rooms')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                tab === 'rooms'
                  ? 'bg-white dark:bg-[#242428] text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              {t.manageRooms} · {rooms.length}
            </button>
          </div>

          {tab !== 'rooms' && (
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchAccountsPlaceholder}
                className="w-full min-h-[38px] ps-9 pe-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#121214] border border-slate-200 dark:border-[#2C2D33] text-xs focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'rooms' ? (
            rooms.length === 0 ? (
              <p className="text-sm text-center text-slate-500 dark:text-zinc-400 py-8">—</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#2C2D33] border border-slate-200 dark:border-[#2C2D33] rounded-xl">
                {rooms.map((room) => (
                  <div
                    key={room.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#5865F2] text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {room.iconText}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{room.name}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                          {room.description || room.category}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteRoom(room.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#F23F43]/10 hover:bg-[#F23F43] text-[#F23F43] hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.deleteRoom}</span>
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : filteredProfiles.length === 0 ? (
            <p className="text-sm text-center text-slate-500 dark:text-zinc-400 py-10">
              {t.noAccountsMatch}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#2C2D33] border border-slate-200 dark:border-[#2C2D33] rounded-xl">
              {filteredProfiles.map((member) => {
                const memberIsAdmin = adminUidSet.has(member.uid);
                const banInfo = bansMap.get(member.uid);
                const isBanned = Boolean(banInfo);
                const isSelf = member.uid === currentUid;
                const isComposingBan = banTargetUid === member.uid;

                return (
                  <div key={member.uid} className="px-4 py-3 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <AvatarImg
                          src={member.avatarUrl}
                          alt={member.displayName}
                          sizeClass="w-10 h-10"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-semibold truncate">
                              {member.displayName}
                            </span>
                            {isSelf && (
                              <span className="text-xs text-slate-500 dark:text-zinc-400">
                                · {t.youLabel}
                              </span>
                            )}
                            {memberIsAdmin && (
                              <span className="text-xs font-medium text-[#5865F2]">
                                · {t.adminLabel}
                              </span>
                            )}
                            {isBanned && (
                              <span className="text-xs font-medium text-[#F23F43]">
                                · {t.bannedLabel}
                              </span>
                            )}
                          </div>
                          <p
                            className="text-xs text-slate-500 dark:text-zinc-400 font-mono truncate"
                            dir="ltr"
                          >
                            @{member.username}
                          </p>
                          {isBanned && banInfo?.reason && (
                            <p className="text-xs text-[#F23F43] mt-0.5 truncate">
                              {banInfo.reason}
                            </p>
                          )}
                        </div>
                      </div>

                      {!isSelf && (
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <button
                            type="button"
                            disabled={busyUid === member.uid}
                            onClick={() => void onToggleAdmin(member.uid, !memberIsAdmin)}
                            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                              memberIsAdmin
                                ? 'bg-slate-200 dark:bg-[#2B2D33] hover:bg-slate-300 dark:hover:bg-[#35373F] text-slate-700 dark:text-zinc-200'
                                : 'bg-[#5865F2]/15 hover:bg-[#5865F2] text-[#5865F2] hover:text-white'
                            }`}
                          >
                            {memberIsAdmin ? t.revokeAdmin : t.grantAdmin}
                          </button>

                          {isBanned ? (
                            <button
                              type="button"
                              disabled={busyUid === member.uid}
                              onClick={async () => {
                                setBusyUid(member.uid);
                                try {
                                  await onUnbanUser(member.uid);
                                } finally {
                                  setBusyUid(null);
                                }
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#23A55A]/15 hover:bg-[#23A55A] text-[#23A55A] hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{t.unbanUser}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyUid === member.uid}
                              onClick={() => {
                                if (isComposingBan) {
                                  setBanTargetUid(null);
                                  setBanReason('');
                                } else {
                                  setBanTargetUid(member.uid);
                                  setBanReason('');
                                }
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#F23F43]/15 hover:bg-[#F23F43] text-[#F23F43] hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{t.banUser}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isComposingBan && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          maxLength={200}
                          value={banReason}
                          onChange={(e) => setBanReason(e.target.value)}
                          placeholder={t.banReasonPlaceholder}
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#121214] border border-slate-200 dark:border-[#2C2D33] text-xs focus:outline-none focus:ring-2 focus:ring-[#F23F43]"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setBanTargetUid(null);
                              setBanReason('');
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-zinc-300 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                          >
                            {t.cancel}
                          </button>
                          <button
                            type="button"
                            disabled={busyUid === member.uid}
                            onClick={() => void handleConfirmBan(member.uid)}
                            className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#F23F43] hover:bg-red-600 text-white text-xs font-semibold cursor-pointer"
                          >
                            {t.banUser}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
