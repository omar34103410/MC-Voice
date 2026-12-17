import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallEndReason, CallSession, OnlineUserSummary, UserProfile, VoiceParticipant } from '../types';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export interface ActiveVoiceChannel {
  roomId: string;
  channelId: string;
  channelKey: string;
}

function playTonePulse(kind: 'incoming' | 'outgoing', ctx: AudioContext) {
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    if (kind === 'incoming') {
      // Pleasant dual-chime incoming ringtone
      [659.25, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.22);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.22);
        gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.22 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.22 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.22);
        osc.stop(now + idx * 0.22 + 0.24);
      });
    } else {
      // Gentle ringback tone
      [440, 480].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.035, now + 0.04);
        gain.gain.setValueAtTime(0.035, now + 0.55);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.75);
      });
    }
  } catch {
    // Browser blocked autoplay until gesture
  }
}

export function useVoiceRTC(profile: UserProfile | null) {
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserSummary[]>([]);
  const [voiceChannels, setVoiceChannels] = useState<Record<string, VoiceParticipant[]>>({});
  const [activeVoice, setActiveVoice] = useState<ActiveVoiceChannel | null>(null);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  // Live Call & Typing state
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [outgoingCall, setOutgoingCall] = useState<CallSession | null>(null);
  const [lastCallNotice, setLastCallNotice] = useState<{
    dmId: string;
    reason: CallEndReason;
    ts: number;
  } | null>(null);
  const [typingPeers, setTypingPeers] = useState<Record<string, boolean>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const profileRef = useRef<UserProfile | null>(profile);
  const activeVoiceRef = useRef<ActiveVoiceChannel | null>(activeVoice);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const audioContextRef = useRef<AudioContext | null>(null);
  const ringAudioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<number | null>(null);
  const typingTimersRef = useRef<Map<string, number>>(new Map());
  const lastSpeakingRef = useRef(false);
  const mutedRef = useRef(muted);
  const deafenedRef = useRef(deafened);
  const videoEnabledRef = useRef(videoEnabled);
  const incomingCallRef = useRef<CallSession | null>(incomingCall);
  const outgoingCallRef = useRef<CallSession | null>(outgoingCall);
  const voiceChannelsRef = useRef<Record<string, VoiceParticipant[]>>(voiceChannels);

  profileRef.current = profile;
  activeVoiceRef.current = activeVoice;
  mutedRef.current = muted;
  deafenedRef.current = deafened;
  videoEnabledRef.current = videoEnabled;
  incomingCallRef.current = incomingCall;
  outgoingCallRef.current = outgoingCall;
  voiceChannelsRef.current = voiceChannels;

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const closePeer = useCallback((peerUid: string) => {
    pendingIceRef.current.delete(peerUid);
    const pc = peerConnsRef.current.get(peerUid);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peerConnsRef.current.delete(peerUid);
    }
    setRemoteStreams((prev) => {
      if (!(peerUid in prev)) return prev;
      const next = { ...prev };
      delete next[peerUid];
      return next;
    });
  }, []);

  const cleanupMediaAndPeers = useCallback(() => {
    if (speakingTimerRef.current !== null) {
      window.clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    for (const uid of Array.from(peerConnsRef.current.keys())) {
      closePeer(uid);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setVideoEnabled(false);
    lastSpeakingRef.current = false;
  }, [closePeer]);

  const flushPendingIce = useCallback(async (peerUid: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerUid);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerUid);
    for (const candidate of queued) {
      await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerUid: string, channelKey: string) => {
      closePeer(peerUid);
      const pc = new RTCPeerConnection(RTC_CONFIG);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'rtc:ice',
            toUid: peerUid,
            channelKey,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        setRemoteStreams((prev) => {
          const existing = prev[peerUid];
          const tracks = event.streams[0]
            ? event.streams[0].getTracks()
            : [...(existing ? existing.getTracks().filter((t) => t.id !== event.track.id) : []), event.track];
          return {
            ...prev,
            [peerUid]: new MediaStream(tracks),
          };
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerUid);
        }
      };

      peerConnsRef.current.set(peerUid, pc);
      return pc;
    },
    [closePeer, sendWs]
  );

  // Ringtone / Ringback Tone loop
  useEffect(() => {
    const mode: 'incoming' | 'outgoing' | null = incomingCall
      ? 'incoming'
      : outgoingCall?.status === 'ringing'
        ? 'outgoing'
        : null;

    if (!mode) {
      if (ringAudioCtxRef.current) {
        void ringAudioCtxRef.current.close().catch(() => {});
        ringAudioCtxRef.current = null;
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    ringAudioCtxRef.current = ctx;
    playTonePulse(mode, ctx);
    const intervalId = window.setInterval(
      () => playTonePulse(mode, ctx),
      mode === 'incoming' ? 2200 : 2600
    );

    return () => {
      window.clearInterval(intervalId);
      void ctx.close().catch(() => {});
      if (ringAudioCtxRef.current === ctx) {
        ringAudioCtxRef.current = null;
      }
    };
  }, [incomingCall, outgoingCall]);

  // Connect WebSocket with auto-reconnect
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: number | null = null;

    function connect() {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) return;
        setWsConnected(true);
        if (profileRef.current) {
          sendWs({
            type: 'client:hello',
            user: {
              uid: profileRef.current.uid,
              displayName: profileRef.current.displayName,
              username: profileRef.current.username,
              avatarUrl: profileRef.current.avatarUrl,
            },
          });
        }
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data);
          switch (msg.type) {
            case 'init': {
              if (Array.isArray(msg.onlineUsers)) setOnlineUsers(msg.onlineUsers);
              if (msg.channels) setVoiceChannels(msg.channels);
              break;
            }
            case 'presence:list': {
              if (Array.isArray(msg.onlineUsers)) setOnlineUsers(msg.onlineUsers);
              break;
            }
            case 'voice:state': {
              if (msg.channels) setVoiceChannels(msg.channels);
              break;
            }
            case 'voice:participant-updated': {
              const p = msg.participant as VoiceParticipant;
              const key = msg.channelKey as string;
              if (!p || !key) break;
              setVoiceChannels((prev) => {
                const list = prev[key] || [];
                const updated = list.map((item) => (item.uid === p.uid ? p : item));
                return { ...prev, [key]: updated };
              });
              break;
            }
            case 'voice:user-left': {
              if (msg.uid) closePeer(msg.uid);
              break;
            }
            case 'call:incoming': {
              const call = msg.call as CallSession | undefined;
              if (call && call.caller.uid !== profileRef.current?.uid) {
                setIncomingCall(call);
              }
              break;
            }
            case 'call:outgoing': {
              const call = msg.call as CallSession | undefined;
              if (call && call.caller.uid === profileRef.current?.uid) {
                setOutgoingCall(call);
              }
              break;
            }
            case 'call:accepted': {
              const dmId = msg.dmId as string | undefined;
              if (!dmId) break;
              if (outgoingCallRef.current?.dmId === dmId) {
                setOutgoingCall(null);
              }
              if (incomingCallRef.current?.dmId === dmId) {
                setIncomingCall(null);
              }
              break;
            }
            case 'call:ended': {
              const dmId = msg.dmId as string | undefined;
              const reason = (msg.reason || 'ended') as CallEndReason;
              if (!dmId) break;
              if (incomingCallRef.current?.dmId === dmId) {
                setIncomingCall(null);
              }
              if (outgoingCallRef.current?.dmId === dmId) {
                setOutgoingCall(null);
                if (reason === 'declined' || reason === 'missed') {
                  setLastCallNotice({ dmId, reason, ts: Date.now() });
                  // If caller is still alone in this ringing DM call, disconnect voice cleanly
                  const key = `dm:${dmId}`;
                  const participants = voiceChannelsRef.current[key] || [];
                  const othersPresent = participants.some((p) => p.uid !== profileRef.current?.uid);
                  if (activeVoiceRef.current?.channelKey === key && !othersPresent) {
                    sendWs({ type: 'voice:leave' });
                    setActiveVoice(null);
                    cleanupMediaAndPeers();
                  }
                }
              }
              break;
            }
            case 'dm:typing': {
              const dmId = msg.dmId as string | undefined;
              const fromUid = msg.fromUid as string | undefined;
              if (!dmId || !fromUid || fromUid === profileRef.current?.uid) break;
              const key = `${dmId}:${fromUid}`;
              const existingTimer = typingTimersRef.current.get(key);
              if (existingTimer) window.clearTimeout(existingTimer);

              if (msg.isTyping) {
                setTypingPeers((prev) => ({ ...prev, [key]: true }));
                const t = window.setTimeout(() => {
                  setTypingPeers((prev) => {
                    if (!prev[key]) return prev;
                    const next = { ...prev };
                    delete next[key];
                    return next;
                  });
                  typingTimersRef.current.delete(key);
                }, 4000);
                typingTimersRef.current.set(key, t);
              } else {
                setTypingPeers((prev) => {
                  if (!prev[key]) return prev;
                  const next = { ...prev };
                  delete next[key];
                  return next;
                });
              }
              break;
            }
            case 'voice:peers': {
              const peers = (msg.peers || []) as VoiceParticipant[];
              const channelKey = msg.channelKey as string;
              for (const peer of peers) {
                const pc = createPeerConnection(peer.uid, channelKey);
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                sendWs({
                  type: 'rtc:offer',
                  toUid: peer.uid,
                  channelKey,
                  sdp: pc.localDescription,
                });
              }
              break;
            }
            case 'rtc:offer': {
              if (!msg.fromUid || !msg.sdp) break;
              const channelKey = msg.channelKey || activeVoiceRef.current?.channelKey || '';
              let pc = peerConnsRef.current.get(msg.fromUid);
              if (!pc || pc.connectionState === 'closed' || pc.connectionState === 'failed') {
                pc = createPeerConnection(msg.fromUid, channelKey);
              }
              if (pc.signalingState !== 'stable') {
                const isPolite = (profileRef.current?.uid || '') < String(msg.fromUid);
                if (!isPolite) break;
                await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
              }
              await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              await flushPendingIce(msg.fromUid, pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              sendWs({
                type: 'rtc:answer',
                toUid: msg.fromUid,
                channelKey,
                sdp: pc.localDescription,
              });
              break;
            }
            case 'rtc:answer': {
              if (!msg.fromUid || !msg.sdp) break;
              const pc = peerConnsRef.current.get(msg.fromUid);
              if (pc && pc.signalingState !== 'stable') {
                await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
                await flushPendingIce(msg.fromUid, pc);
              }
              break;
            }
            case 'rtc:ice': {
              if (!msg.fromUid || !msg.candidate) break;
              const pc = peerConnsRef.current.get(msg.fromUid);
              if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
              } else {
                const queue = pendingIceRef.current.get(msg.fromUid) || [];
                queue.push(msg.candidate);
                pendingIceRef.current.set(msg.fromUid, queue);
              }
              break;
            }
          }
        } catch {
          // Ignore malformed ws messages
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connect, 2000);
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      for (const timer of typingTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      typingTimersRef.current.clear();
      cleanupMediaAndPeers();
      wsRef.current?.close();
    };
  }, [cleanupMediaAndPeers, closePeer, createPeerConnection, flushPendingIce, sendWs]);

  // Broadcast updated user identity when profile loads/changes
  useEffect(() => {
    if (!profile || !wsConnected) return;
    sendWs({
      type: 'client:hello',
      user: {
        uid: profile.uid,
        displayName: profile.displayName,
        username: profile.username,
        avatarUrl: profile.avatarUrl,
      },
    });
  }, [profile, wsConnected, sendWs]);

  const startVoiceActivityDetector = useCallback(
    (stream: MediaStream) => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        speakingTimerRef.current = window.setInterval(() => {
          if (mutedRef.current || deafenedRef.current) {
            if (lastSpeakingRef.current) {
              lastSpeakingRef.current = false;
              sendWs({ type: 'voice:status', speaking: false });
            }
            return;
          }
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          const isSpeaking = avg > 16;
          if (isSpeaking !== lastSpeakingRef.current) {
            lastSpeakingRef.current = isSpeaking;
            sendWs({ type: 'voice:status', speaking: isSpeaking });
          }
        }, 180);
      } catch {
        // Voice activity detection unavailable
      }
    },
    [sendWs]
  );

  const joinVoice = useCallback(
    async (roomId: string, channelId: string) => {
      if (!profileRef.current) return;
      const channelKey = `${roomId}:${channelId}`;
      if (activeVoiceRef.current?.channelKey === channelKey) return;

      cleanupMediaAndPeers();
      setMicDenied(false);

      let effectiveMuted = mutedRef.current;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: false,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !effectiveMuted && !deafenedRef.current;
        });
        startVoiceActivityDetector(stream);
      } catch {
        setMicDenied(true);
        effectiveMuted = true;
        setMuted(true);
      }

      setActiveVoice({ roomId, channelId, channelKey });
      sendWs({
        type: 'voice:join',
        roomId,
        channelId,
        muted: effectiveMuted,
        deafened: deafenedRef.current,
        videoEnabled: false,
      });
    },
    [cleanupMediaAndPeers, sendWs, startVoiceActivityDetector]
  );

  const leaveVoice = useCallback(() => {
    if (outgoingCallRef.current && activeVoiceRef.current?.channelKey === `dm:${outgoingCallRef.current.dmId}`) {
      sendWs({ type: 'call:cancel', dmId: outgoingCallRef.current.dmId });
      setOutgoingCall(null);
    }
    sendWs({ type: 'voice:leave' });
    setActiveVoice(null);
    cleanupMediaAndPeers();
  }, [cleanupMediaAndPeers, sendWs]);

  const ringFriend = useCallback(
    async (dmId: string, toUid: string) => {
      if (!profileRef.current || !dmId || !toUid) return;
      setLastCallNotice(null);
      await joinVoice('dm', dmId);
      sendWs({ type: 'call:ring', dmId, toUid });
    },
    [joinVoice, sendWs]
  );

  const acceptIncomingCall = useCallback(async (): Promise<string | null> => {
    const call = incomingCallRef.current;
    if (!call) return null;
    setIncomingCall(null);
    sendWs({ type: 'call:accept', dmId: call.dmId });
    await joinVoice('dm', call.dmId);
    return call.dmId;
  }, [joinVoice, sendWs]);

  const declineIncomingCall = useCallback(() => {
    const call = incomingCallRef.current;
    if (!call) return;
    setIncomingCall(null);
    sendWs({ type: 'call:decline', dmId: call.dmId });
  }, [sendWs]);

  const cancelOutgoingCall = useCallback(() => {
    const call = outgoingCallRef.current;
    if (!call) return;
    setOutgoingCall(null);
    sendWs({ type: 'call:cancel', dmId: call.dmId });
    if (activeVoiceRef.current?.channelKey === `dm:${call.dmId}`) {
      sendWs({ type: 'voice:leave' });
      setActiveVoice(null);
      cleanupMediaAndPeers();
    }
  }, [cleanupMediaAndPeers, sendWs]);

  const sendTyping = useCallback(
    (dmId: string, toUid: string, isTyping: boolean) => {
      sendWs({ type: 'dm:typing', dmId, toUid, isTyping });
    },
    [sendWs]
  );

  const clearCallNotice = useCallback(() => {
    setLastCallNotice(null);
  }, []);

  const toggleMute = useCallback(() => {
    const nextMuted = !mutedRef.current;
    setMuted(nextMuted);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted && !deafenedRef.current;
      });
    }
    sendWs({ type: 'voice:status', muted: nextMuted, speaking: false });
  }, [sendWs]);

  const toggleDeafen = useCallback(() => {
    const nextDeafened = !deafenedRef.current;
    setDeafened(nextDeafened);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !mutedRef.current && !nextDeafened;
      });
    }
    sendWs({ type: 'voice:status', deafened: nextDeafened, speaking: false });
  }, [sendWs]);

  const toggleVideo = useCallback(async () => {
    const nextVideo = !videoEnabledRef.current;
    if (nextVideo) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 360 } },
        });
        const videoTrack = camStream.getVideoTracks()[0];
        if (videoTrack) {
          const stream = localStreamRef.current || new MediaStream();
          stream.addTrack(videoTrack);
          localStreamRef.current = stream;
          setLocalStream(new MediaStream(stream.getTracks()));

          for (const [peerUid, pc] of peerConnsRef.current.entries()) {
            pc.addTrack(videoTrack, stream);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({
              type: 'rtc:offer',
              toUid: peerUid,
              channelKey: activeVoiceRef.current?.channelKey || '',
              sdp: pc.localDescription,
            });
          }
          setVideoEnabled(true);
          sendWs({ type: 'voice:status', videoEnabled: true });
        }
      } catch {
        setVideoEnabled(false);
      }
    } else {
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      }
      setVideoEnabled(false);
      sendWs({ type: 'voice:status', videoEnabled: false });
    }
  }, [sendWs]);

  return {
    wsConnected,
    onlineUsers,
    voiceChannels,
    activeVoice,
    muted,
    deafened,
    videoEnabled,
    micDenied,
    localStream,
    remoteStreams,
    incomingCall,
    outgoingCall,
    lastCallNotice,
    typingPeers,
    joinVoice,
    leaveVoice,
    ringFriend,
    acceptIncomingCall,
    declineIncomingCall,
    cancelOutgoingCall,
    sendTyping,
    clearCallNotice,
    toggleMute,
    toggleDeafen,
    toggleVideo,
  };
}
