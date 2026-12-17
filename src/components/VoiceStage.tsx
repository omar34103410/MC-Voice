import { useEffect, useRef } from 'react';
import { HeadphoneOff, Headphones, Mic, MicOff, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react';
import { UI_COPY } from '../constants';
import type { AppLanguage, Channel, VoiceParticipant } from '../types';
import { AvatarImg } from './AvatarImg';

export function RemoteAudioSink({ stream, deafened }: { stream: MediaStream; deafened: boolean }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.srcObject = stream;
    el.muted = deafened;
    void el.play().catch(() => {});
  }, [stream, deafened]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

function PeerVideoTile({
  stream,
  isSelf,
}: {
  stream: MediaStream;
  isSelf: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => {});
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={isSelf}
      className="w-full h-full object-cover rounded-xl"
    />
  );
}

interface VoiceStageProps {
  lang: AppLanguage;
  channel: Channel | null;
  participants: VoiceParticipant[];
  currentUid: string;
  isConnectedHere: boolean;
  muted: boolean;
  deafened: boolean;
  videoEnabled: boolean;
  micDenied: boolean;
  localStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  compact?: boolean;
  onJoin: () => void;
  onLeave: () => void;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleVideo: () => void;
}

export function VoiceStage({
  lang,
  channel,
  participants,
  currentUid,
  isConnectedHere,
  muted,
  deafened,
  videoEnabled,
  micDenied,
  localStream,
  remoteStreams,
  compact = false,
  onJoin,
  onLeave,
  onToggleMute,
  onToggleDeafen,
  onToggleVideo,
}: VoiceStageProps) {
  const t = UI_COPY[lang];
  const anyVideoActive = participants.some((p) => {
    const stream = p.uid === currentUid ? localStream : remoteStreams[p.uid];
    return Boolean(p.videoEnabled && stream && stream.getVideoTracks().length > 0);
  });

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-[#0E1116]">
      {/* Stage Content */}
      <div className={`flex-1 overflow-y-auto ${compact ? 'p-3' : 'p-4 sm:p-6'}`}>
        {!channel ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 space-y-2">
            <Volume2 className="w-10 h-10 opacity-40" />
            <p className="text-sm">{t.emptyVoiceStage}</p>
          </div>
        ) : (
          <div className={`max-w-5xl mx-auto ${compact ? 'space-y-2.5' : 'space-y-5'}`}>
            {!compact && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-[#262E3D] pb-4">
                <div className="flex items-center gap-2.5">
                  <Volume2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <h2 className="text-base font-bold">{channel.name}</h2>
                  <span className="text-xs text-slate-500 font-mono">
                    · {participants.length}
                  </span>
                </div>

                {!isConnectedHere && (
                  <button
                    type="button"
                    onClick={onJoin}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Headphones className="w-4 h-4" />
                    <span>{t.joinVoice}</span>
                  </button>
                )}
              </div>
            )}

            {micDenied && isConnectedHere && (
              <div className="text-xs sm:text-sm text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-2">
                {t.micDeniedNotice}
              </div>
            )}

            {participants.length === 0 ? (
              <div className={compact ? 'py-4 text-center space-y-2' : 'py-16 text-center space-y-4'}>
                {!compact && (
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-200/70 dark:bg-[#171C24] flex items-center justify-center text-slate-500">
                    <Volume2 className="w-7 h-7" />
                  </div>
                )}
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t.emptyVoiceStage}
                </p>
              </div>
            ) : (
              <div
                className={
                  compact
                    ? 'grid grid-cols-2 gap-2.5'
                    : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
                }
              >
                {participants.map((p) => {
                  const isSelf = p.uid === currentUid;
                  const stream = isSelf ? localStream : remoteStreams[p.uid];
                  const hasVideo = Boolean(
                    p.videoEnabled && stream && stream.getVideoTracks().length > 0
                  );

                  return (
                    <div
                      key={p.uid}
                      className={`relative rounded-2xl border bg-white dark:bg-[#171C24] overflow-hidden transition-colors ${
                        p.speaking
                          ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                          : 'border-slate-200 dark:border-[#262E3D]'
                      }`}
                    >
                      <div
                        className={`flex flex-col items-center justify-center bg-slate-100/70 dark:bg-[#11151C] ${
                          compact && !anyVideoActive
                            ? 'py-3 px-3'
                            : 'aspect-video p-4'
                        }`}
                      >
                        {hasVideo && stream ? (
                          <PeerVideoTile stream={stream} isSelf={isSelf} />
                        ) : (
                          <div className="flex flex-col items-center gap-2">
                            <div
                              className={`rounded-full p-0.5 transition-all ${
                                p.speaking ? 'ring-2 ring-emerald-500' : ''
                              }`}
                            >
                              <AvatarImg
                                src={p.avatarUrl}
                                alt={p.displayName}
                                fallbackText={p.displayName}
                                sizeClass={compact ? 'w-11 h-11' : 'w-16 h-16'}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className={`${compact ? 'px-3 py-2' : 'px-4 py-3'} flex items-center justify-between gap-2`}>
                        <div className="min-w-0">
                          <p className={`${compact ? 'text-xs' : 'text-sm'} font-semibold truncate`}>
                            {p.displayName}{' '}
                            {isSelf && (
                              <span className="text-[11px] font-normal text-slate-500">
                                ({t.youLabel})
                              </span>
                            )}
                          </p>
                          {!compact && (
                            <p className="text-xs text-slate-500 font-mono truncate" dir="ltr">
                              @{p.username}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 text-[11px] shrink-0">
                          {p.deafened ? (
                            <span className="flex items-center gap-1 text-red-500">
                              <HeadphoneOff className="w-3.5 h-3.5" />
                              {!compact && <span>{t.deafenedLabel}</span>}
                            </span>
                          ) : p.muted ? (
                            <span className="flex items-center gap-1 text-amber-500">
                              <MicOff className="w-3.5 h-3.5" />
                              {!compact && <span>{t.mutedLabel}</span>}
                            </span>
                          ) : p.speaking ? (
                            <span className="flex items-center gap-1 text-emerald-500 font-medium">
                              <Mic className="w-3.5 h-3.5" />
                              {!compact && <span>{t.speakingLabel}</span>}
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-slate-500">
                              <Mic className="w-3.5 h-3.5" />
                              {!compact && <span>{t.listeningLabel}</span>}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Voice Control Dock */}
      {isConnectedHere && (
        <div className={`border-t border-slate-200 dark:border-[#262E3D] bg-white dark:bg-[#171C24] ${compact ? 'px-3 py-2' : 'px-4 py-3'}`}>
          <div className="max-w-xl mx-auto flex items-center justify-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onToggleMute}
              className={`${compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-xs sm:text-sm'} rounded-xl font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                muted
                  ? 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30'
                  : 'bg-slate-100 dark:bg-[#1D232E] text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-[#262E3D]'
              }`}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{muted ? t.unmuteMic : t.muteMic}</span>
            </button>

            <button
              type="button"
              onClick={onToggleDeafen}
              className={`${compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-xs sm:text-sm'} rounded-xl font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                deafened
                  ? 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30'
                  : 'bg-slate-100 dark:bg-[#1D232E] text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-[#262E3D]'
              }`}
            >
              {deafened ? (
                <HeadphoneOff className="w-4 h-4" />
              ) : (
                <Headphones className="w-4 h-4" />
              )}
              <span>{deafened ? t.undeafen : t.deafen}</span>
            </button>

            <button
              type="button"
              onClick={onToggleVideo}
              className={`${compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-xs sm:text-sm'} rounded-xl font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                videoEnabled
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-[#1D232E] text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-[#262E3D]'
              }`}
            >
              {videoEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              <span>{videoEnabled ? t.cameraOff : t.cameraOn}</span>
            </button>

            <button
              type="button"
              onClick={onLeave}
              className={`${compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-xs sm:text-sm'} rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer`}
            >
              <PhoneOff className="w-4 h-4" />
              <span>{t.leaveVoice}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
