import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Ban,
  Check,
  Globe,
  Hash,
  HeadphoneOff,
  Headphones,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  PhoneCall,
  PhoneOff,
  Plus,
  Search,
  Send,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { APP_ASSETS, BOOTSTRAP_ADMIN_EMAIL, CATEGORY_LABELS, UI_COPY } from './constants';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { useVoiceRTC } from './hooks/useVoiceRTC';
import {
  VALIDATION_LIMITS,
  type AppLanguage,
  type AppTheme,
  type BanRecord,
  type Channel,
  type ChannelType,
  type ChatMessage,
  type DmMessage,
  type DmThread,
  type Friendship,
  type Room,
  type RoomCategory,
  type UserPrivate,
  type UserProfile,
} from './types';
import { AdminPanelModal } from './components/AdminPanelModal';
import { AvatarImg } from './components/AvatarImg';
import { CreateChannelModal } from './components/CreateChannelModal';
import { CreateRoomModal } from './components/CreateRoomModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { RemoteAudioSink, VoiceStage } from './components/VoiceStage';

type ActiveSpace = 'home' | 'room';
type FriendsTab = 'online' | 'all' | 'pending' | 'add';
type MobileTab = 'home' | 'chat' | 'voice' | 'active';

function getTimeMillis(ts: { seconds: number; nanoseconds: number } | Date | unknown | null | undefined): number {
  if (!ts) return Date.now();
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

function formatMessageTime(ts: ChatMessage['createdAt'], lang: AppLanguage): string {
  const ms = getTimeMillis(ts);
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function makePairId(a: string, b: string): string {
  return [a, b].sort().join('_');
}

function MCVoiceWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [lang, setLang] = useState<AppLanguage>(() => {
    const saved = localStorage.getItem('mc_voice_lang');
    return saved === 'en' ? 'en' : 'ar';
  });
  const [theme, setTheme] = useState<AppTheme>(() => {
    const saved = localStorage.getItem('mc_voice_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  // Discord-matched navigation state
  const [activeSpace, setActiveSpace] = useState<ActiveSpace>('home');
  const [friendsTab, setFriendsTab] = useState<FriendsTab>('online');
  const [selectedDmId, setSelectedDmId] = useState<string | null>(null);

  // Rooms & Channels
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selectedTextChannelId, setSelectedTextChannelId] = useState<string | null>(null);
  const [selectedVoiceChannelId, setSelectedVoiceChannelId] = useState<string | null>(null);
  const [roomStageMode, setRoomStageMode] = useState<'chat' | 'voice'>('chat');

  // Friends & DMs
  const [directoryProfiles, setDirectoryProfiles] = useState<UserProfile[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [dmThreads, setDmThreads] = useState<DmThread[]>([]);
  const [dmMessages, setDmMessages] = useState<DmMessage[]>([]);

  // Room messages
  const [roomMessages, setRoomMessages] = useState<ChatMessage[]>([]);
  const [messageInput, setMessageInput] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);

  // Add Friend + Quick Conversation Finder
  const [friendUsernameInput, setFriendUsernameInput] = useState('');
  const [friendFeedback, setFriendFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sendingFriendReq, setSendingFriendReq] = useState(false);
  const [showFinderModal, setShowFinderModal] = useState(false);
  const [finderQuery, setFinderQuery] = useState('');

  // Modals & Mobile Tabs
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminUidSet, setAdminUidSet] = useState<Set<string>>(new Set());
  const [myBan, setMyBan] = useState<BanRecord | null>(null);
  const [bansMap, setBansMap] = useState<Map<string, BanRecord>>(new Map());
  const [mobileTab, setMobileTab] = useState<MobileTab>('home');
  const [seeding, setSeeding] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const t = UI_COPY[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('mc_voice_lang', lang);
  }, [lang]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('mc_voice_theme', theme);
  }, [theme]);

  // Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setProfileLoaded(false);
        setIsAdmin(false);
        setAdminUidSet(new Set());
        setMyBan(null);
        setBansMap(new Map());
        setShowAdminPanel(false);
        setRooms([]);
        setChannels([]);
        setRoomMessages([]);
        setDmThreads([]);
        setDmMessages([]);
        setFriendships([]);
        setDirectoryProfiles([]);
      }
    });
    return unsub;
  }, []);

  const uid = firebaseUser?.uid ?? null;

  // Load current user profile, preferences, and admin status
  useEffect(() => {
    if (!authReady || !uid || !firebaseUser) return;
    let active = true;

    async function loadAccount() {
      try {
        const [profSnap, privSnap, adminSnap] = await Promise.all([
          getDoc(doc(db, 'profiles', uid!)),
          getDoc(doc(db, 'users', uid!)),
          getDoc(doc(db, 'admins', uid!)),
        ]);
        if (!active) return;

        const isBootstrapAdmin = Boolean(
          firebaseUser?.emailVerified &&
            firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL
        );
        const hasAdminRecord = adminSnap.exists();
        setIsAdmin(isBootstrapAdmin || hasAdminRecord);

        if (isBootstrapAdmin && !hasAdminRecord) {
          void setDoc(doc(db, 'admins', uid!), {
            uid: uid!,
            grantedBy: uid!,
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }

        if (privSnap.exists()) {
          const priv = privSnap.data() as UserPrivate;
          if (priv.preferredLang === 'ar' || priv.preferredLang === 'en') setLang(priv.preferredLang);
          if (priv.theme === 'dark' || priv.theme === 'light') setTheme(priv.theme);
        }
        if (profSnap.exists()) {
          setProfile(profSnap.data() as UserProfile);
          setShowProfileModal(false);
        } else {
          setProfile(null);
          setShowProfileModal(true);
        }
        setProfileLoaded(true);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `profiles/${uid}`);
      }
    }

    void loadAccount();
    return () => {
      active = false;
    };
  }, [authReady, uid, firebaseUser]);

  // Listen to admin registry & active bans when user is an Admin
  useEffect(() => {
    if (!authReady || !uid || !isAdmin) return;
    const q = query(collection(db, 'admins'), limit(50));
    return onSnapshot(
      q,
      (snap) => setAdminUidSet(new Set(snap.docs.map((d) => d.id))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'admins')
    );
  }, [authReady, uid, isAdmin]);

  useEffect(() => {
    if (!authReady || !uid || !isAdmin) return;
    const q = query(collection(db, 'bans'), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        const next = new Map<string, BanRecord>();
        snap.docs.forEach((d) => next.set(d.id, d.data() as BanRecord));
        setBansMap(next);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'bans')
    );
  }, [authReady, uid, isAdmin]);

  // Listen to current user's live ban status
  useEffect(() => {
    if (!authReady || !uid) {
      setMyBan(null);
      return;
    }
    return onSnapshot(
      doc(db, 'bans', uid),
      (snap) => {
        if (snap.exists()) {
          setMyBan(snap.data() as BanRecord);
          setShowAdminPanel(false);
          setShowProfileModal(false);
          setShowCreateRoom(false);
          setShowCreateChannel(false);
        } else {
          setMyBan(null);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `bans/${uid}`)
    );
  }, [authReady, uid]);

  const voice = useVoiceRTC(profile);

  useEffect(() => {
    if (myBan) {
      voice.leaveVoice();
    }
  }, [myBan, voice]);

  // Listen to directory profiles (Admin sees all accounts; others see public profiles)
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = isAdmin
      ? query(collection(db, 'profiles'), limit(200))
      : query(collection(db, 'profiles'), where('isPublic', '==', true), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UserProfile);
        list.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setDirectoryProfiles(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'profiles')
    );
  }, [authReady, uid, isAdmin]);

  // Listen to friendships involving current user
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(collection(db, 'friendships'), where('users', 'array-contains', uid), limit(60));
    return onSnapshot(
      q,
      (snap) => setFriendships(snap.docs.map((d) => d.data() as Friendship)),
      (error) => handleFirestoreError(error, OperationType.LIST, 'friendships')
    );
  }, [authReady, uid]);

  // Listen to DM threads involving current user
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(collection(db, 'dms'), where('users', 'array-contains', uid), limit(40));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as DmThread);
        list.sort((a, b) => getTimeMillis(b.updatedAt) - getTimeMillis(a.updatedAt));
        setDmThreads(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'dms')
    );
  }, [authReady, uid]);

  // Listen to messages of active DM thread
  useEffect(() => {
    if (!authReady || !uid || activeSpace !== 'home' || !selectedDmId) {
      setDmMessages([]);
      return;
    }
    const path = `dms/${selectedDmId}/messages`;
    const q = query(collection(db, 'dms', selectedDmId, 'messages'), where('dmId', '==', selectedDmId), limit(80));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as DmMessage);
        list.sort((a, b) => getTimeMillis(a.createdAt) - getTimeMillis(b.createdAt));
        setDmMessages(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
  }, [authReady, uid, activeSpace, selectedDmId]);

  // Listen to public rooms
  useEffect(() => {
    if (!authReady || !uid) return;
    const q = query(collection(db, 'rooms'), where('isPublic', '==', true), limit(40));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Room);
        list.sort((a, b) => getTimeMillis(a.createdAt) - getTimeMillis(b.createdAt));
        setRooms(list);
        setSelectedRoomId((prev) => (prev && list.some((r) => r.id === prev) ? prev : list[0]?.id ?? null));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'rooms')
    );
  }, [authReady, uid]);

  // Listen to channels of selected room
  useEffect(() => {
    if (!authReady || !uid || !selectedRoomId) {
      setChannels([]);
      setSelectedTextChannelId(null);
      setSelectedVoiceChannelId(null);
      return;
    }
    const path = `rooms/${selectedRoomId}/channels`;
    const q = query(collection(db, 'rooms', selectedRoomId, 'channels'), where('roomId', '==', selectedRoomId), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Channel);
        list.sort((a, b) => getTimeMillis(a.createdAt) - getTimeMillis(b.createdAt));
        setChannels(list);
        const textCh = list.find((c) => c.type === 'text');
        const voiceCh = list.find((c) => c.type === 'voice');
        setSelectedTextChannelId((prev) =>
          prev && list.some((c) => c.id === prev && c.type === 'text') ? prev : textCh?.id ?? null
        );
        setSelectedVoiceChannelId((prev) =>
          prev && list.some((c) => c.id === prev && c.type === 'voice') ? prev : voiceCh?.id ?? null
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
  }, [authReady, uid, selectedRoomId]);

  // Listen to messages of active room text channel
  useEffect(() => {
    if (!authReady || !uid || activeSpace !== 'room' || !selectedRoomId || !selectedTextChannelId) {
      setRoomMessages([]);
      return;
    }
    const path = `rooms/${selectedRoomId}/channels/${selectedTextChannelId}/messages`;
    const q = query(
      collection(db, 'rooms', selectedRoomId, 'channels', selectedTextChannelId, 'messages'),
      where('roomId', '==', selectedRoomId),
      where('channelId', '==', selectedTextChannelId),
      limit(80)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ChatMessage);
        list.sort((a, b) => getTimeMillis(a.createdAt) - getTimeMillis(b.createdAt));
        setRoomMessages(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
  }, [authReady, uid, activeSpace, selectedRoomId, selectedTextChannelId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomMessages.length, dmMessages.length, selectedDmId, selectedTextChannelId]);

  const profileMap = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const p of directoryProfiles) map.set(p.uid, p);
    if (profile) map.set(profile.uid, profile);
    return map;
  }, [directoryProfiles, profile]);

  const onlineUidSet = useMemo(() => new Set(voice.onlineUsers.map((u) => u.uid)), [voice.onlineUsers]);

  const acceptedFriends = useMemo(() => {
    if (!uid) return [];
    return friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => {
        const peerUid = f.user1 === uid ? f.user2 : f.user1;
        return { friendship: f, peerUid, peer: profileMap.get(peerUid) || null };
      })
      .filter((item) => item.peer !== null);
  }, [friendships, profileMap, uid]);

  const pendingFriendships = useMemo(() => {
    if (!uid) return [];
    return friendships
      .filter((f) => f.status === 'pending')
      .map((f) => {
        const peerUid = f.user1 === uid ? f.user2 : f.user1;
        const incoming = f.requesterId !== uid;
        return { friendship: f, peerUid, incoming, peer: profileMap.get(peerUid) || null };
      });
  }, [friendships, profileMap, uid]);

  const incomingPendingCount = useMemo(
    () => pendingFriendships.filter((p) => p.incoming).length,
    [pendingFriendships]
  );

  const activeVoicePeersAll = useMemo(() => {
    const list: { channelKey: string; roomId: string; channelId: string; participant: (typeof voice.voiceChannels)[string][number] }[] = [];
    for (const [channelKey, arr] of Object.entries(voice.voiceChannels)) {
      for (const participant of arr) {
        if (participant.uid !== uid) {
          list.push({
            channelKey,
            roomId: participant.roomId,
            channelId: participant.channelId,
            participant,
          });
        }
      }
    }
    return list;
  }, [uid, voice.voiceChannels]);

  const handleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    voice.leaveVoice();
    setShowProfileModal(false);
    setShowAdminPanel(false);
    await signOut(auth);
  };

  const handleSaveProfile = async (payload: {
    displayName: string;
    username: string;
    avatarUrl: string;
    bio: string;
    lang: AppLanguage;
    theme: AppTheme;
  }) => {
    if (!firebaseUser) return;
    const currentUid = firebaseUser.uid;
    const oldUsername = profile?.username?.toLowerCase() ?? null;
    const nextUsername = payload.username.toLowerCase();

    if (oldUsername !== nextUsername) {
      try {
        const claimSnap = await getDoc(doc(db, 'usernames', nextUsername));
        if (claimSnap.exists() && claimSnap.data()?.uid !== currentUid) {
          throw new Error(t.usernameTaken);
        }
      } catch (err) {
        if (err instanceof Error && err.message === t.usernameTaken) throw err;
        handleFirestoreError(err, OperationType.GET, `usernames/${nextUsername}`);
      }
    }

    try {
      const batch = writeBatch(db);
      if (oldUsername !== nextUsername) {
        if (oldUsername) batch.delete(doc(db, 'usernames', oldUsername));
        batch.set(doc(db, 'usernames', nextUsername), {
          uid: currentUid,
          username: nextUsername,
          createdAt: serverTimestamp(),
        });
      }

      const profileRef = doc(db, 'profiles', currentUid);
      if (profile) {
        batch.update(profileRef, {
          displayName: payload.displayName,
          username: nextUsername,
          avatarUrl: payload.avatarUrl,
          bio: payload.bio,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(profileRef, {
          uid: currentUid,
          displayName: payload.displayName,
          username: nextUsername,
          avatarUrl: payload.avatarUrl,
          bio: payload.bio,
          isPublic: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'users', currentUid), {
        uid: currentUid,
        email: (firebaseUser.email || 'user@mcvoice.app').slice(0, 128),
        preferredLang: payload.lang,
        theme: payload.theme,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setLang(payload.lang);
      setTheme(payload.theme);
      setProfile({
        uid: currentUid,
        displayName: payload.displayName,
        username: nextUsername,
        avatarUrl: payload.avatarUrl,
        bio: payload.bio,
        isPublic: true,
      });
      setShowProfileModal(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `profiles/${currentUid}`);
    }
  };

  const handleSendFriendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    setFriendFeedback(null);
    const clean = friendUsernameInput.trim().toLowerCase().replace(/^@/, '');
    if (!clean) return;

    if (profile && clean === profile.username.toLowerCase()) {
      setFriendFeedback({ type: 'err', text: t.cannotAddSelf });
      return;
    }

    if (
      clean.length < VALIDATION_LIMITS.USERNAME_MIN ||
      clean.length > VALIDATION_LIMITS.USERNAME_MAX ||
      !/^[a-z0-9_]+$/.test(clean)
    ) {
      setFriendFeedback({ type: 'err', text: t.userNotFound });
      return;
    }

    setSendingFriendReq(true);
    try {
      const claimSnap = await getDoc(doc(db, 'usernames', clean));
      if (!claimSnap.exists()) {
        setFriendFeedback({ type: 'err', text: t.userNotFound });
        return;
      }
      const targetUid = String(claimSnap.data().uid);
      if (targetUid === uid) {
        setFriendFeedback({ type: 'err', text: t.cannotAddSelf });
        return;
      }
      const pairId = makePairId(uid, targetUid);
      if (friendships.some((f) => f.id === pairId)) {
        setFriendFeedback({ type: 'err', text: t.alreadyFriends });
        return;
      }
      const existingSnap = await getDoc(doc(db, 'friendships', pairId));
      if (existingSnap.exists()) {
        setFriendFeedback({ type: 'err', text: t.alreadyFriends });
        return;
      }

      const sortedUsers = [uid, targetUid].sort() as [string, string];
      await setDoc(doc(db, 'friendships', pairId), {
        id: pairId,
        users: sortedUsers,
        user1: sortedUsers[0],
        user2: sortedUsers[1],
        requesterId: uid,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setFriendUsernameInput('');
      setFriendFeedback({ type: 'ok', text: t.requestSent });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'friendships');
    } finally {
      setSendingFriendReq(false);
    }
  };

  const handleAcceptFriend = async (friendshipId: string) => {
    try {
      await updateDoc(doc(db, 'friendships', friendshipId), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `friendships/${friendshipId}`);
    }
  };

  const handleRemoveFriendship = async (friendshipId: string) => {
    try {
      await deleteDoc(doc(db, 'friendships', friendshipId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `friendships/${friendshipId}`);
    }
  };

  const openOrCreateDm = useCallback(
    async (peerUid: string, startCall = false) => {
      if (!uid || peerUid === uid) return;
      const dmId = makePairId(uid, peerUid);
      const sortedUsers = [uid, peerUid].sort() as [string, string];
      try {
        if (!dmThreads.some((d) => d.id === dmId)) {
          const ref = doc(db, 'dms', dmId);
          const snap = await getDoc(ref);
          if (!snap.exists()) {
            await setDoc(ref, {
              id: dmId,
              users: sortedUsers,
              lastMessage: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        setActiveSpace('home');
        setSelectedDmId(dmId);
        setShowFinderModal(false);
        setMobileTab('chat');
        if (startCall) {
          void voice.ringFriend(dmId, peerUid);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `dms/${dmId}`);
      }
    },
    [dmThreads, uid, voice]
  );

  const handleAcceptIncomingCall = useCallback(async () => {
    const incoming = voice.incomingCall;
    if (!incoming || !uid) return;
    const dmId = await voice.acceptIncomingCall();
    if (!dmId) return;
    const sortedUsers = [uid, incoming.caller.uid].sort() as [string, string];
    try {
      if (!dmThreads.some((d) => d.id === dmId)) {
        const ref = doc(db, 'dms', dmId);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            id: dmId,
            users: sortedUsers,
            lastMessage: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // DM thread creation will retry on first message if needed
    }
    setActiveSpace('home');
    setSelectedDmId(dmId);
    setShowFinderModal(false);
    setMobileTab('chat');
  }, [dmThreads, uid, voice]);

  const handleCreateRoom = async (payload: {
    name: string;
    description: string;
    category: RoomCategory;
    iconText: string;
  }) => {
    if (!uid) return;
    const roomId = doc(collection(db, 'rooms')).id;
    const voiceChId = doc(collection(db, 'rooms', roomId, 'channels')).id;
    const textChId = doc(collection(db, 'rooms', roomId, 'channels')).id;

    try {
      await setDoc(doc(db, 'rooms', roomId), {
        id: roomId,
        name: payload.name,
        description: payload.description,
        category: payload.category,
        iconText: payload.iconText,
        ownerId: uid,
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      batch.set(doc(db, 'rooms', roomId, 'channels', voiceChId), {
        id: voiceChId,
        roomId,
        name: lang === 'ar' ? 'الجلسة الصوتية' : 'Voice Lounge',
        type: 'voice',
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'rooms', roomId, 'channels', textChId), {
        id: textChId,
        roomId,
        name: lang === 'ar' ? 'عام' : 'general',
        type: 'text',
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setSelectedRoomId(roomId);
      setSelectedTextChannelId(textChId);
      setSelectedVoiceChannelId(voiceChId);
      setActiveSpace('room');
      setRoomStageMode('chat');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}`);
    }
  };

  const handleSeedStarterRooms = async () => {
    if (!uid || seeding) return;
    setSeeding(true);
    try {
      await handleCreateRoom({
        name: lang === 'ar' ? 'مجتمع MC العام' : 'MC Community Hub',
        description:
          lang === 'ar'
            ? 'الغرفة الرئيسية للتعارف والدردشة الصوتية للجميع'
            : 'Main community space for voice & chat',
        category: 'general',
        iconText: 'MC',
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateChannel = async (payload: { name: string; type: ChannelType }) => {
    if (!uid || !selectedRoomId) return;
    const chRef = doc(collection(db, 'rooms', selectedRoomId, 'channels'));
    try {
      await setDoc(chRef, {
        id: chRef.id,
        roomId: selectedRoomId,
        name: payload.name,
        type: payload.type,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
      if (payload.type === 'text') {
        setSelectedTextChannelId(chRef.id);
        setRoomStageMode('chat');
      } else {
        setSelectedVoiceChannelId(chRef.id);
        setRoomStageMode('voice');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `rooms/${selectedRoomId}/channels/${chRef.id}`);
    }
  };

  const handleSendRoomMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !profile || !selectedRoomId || !selectedTextChannelId) return;
    const text = messageInput.trim().slice(0, VALIDATION_LIMITS.MESSAGE_MAX);
    if (!text) return;

    setSendingMessage(true);
    setMessageInput('');
    const msgRef = doc(
      collection(db, 'rooms', selectedRoomId, 'channels', selectedTextChannelId, 'messages')
    );
    try {
      await setDoc(msgRef, {
        id: msgRef.id,
        roomId: selectedRoomId,
        channelId: selectedTextChannelId,
        authorId: uid,
        authorName: profile.displayName,
        authorUsername: profile.username,
        authorAvatar: profile.avatarUrl,
        content: text,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      setMessageInput(text);
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `rooms/${selectedRoomId}/channels/${selectedTextChannelId}/messages/${msgRef.id}`
      );
    } finally {
      setSendingMessage(false);
    }
  };

  const handleSendDmMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !profile || !selectedDmId) return;
    const text = messageInput.trim().slice(0, VALIDATION_LIMITS.MESSAGE_MAX);
    if (!text) return;

    const peerUid = selectedDmThread?.users.find((u) => u !== uid);
    if (peerUid) {
      voice.sendTyping(selectedDmId, peerUid, false);
      lastTypingSentRef.current = 0;
    }

    setSendingMessage(true);
    setMessageInput('');
    const msgRef = doc(collection(db, 'dms', selectedDmId, 'messages'));
    try {
      const batch = writeBatch(db);
      batch.set(msgRef, {
        id: msgRef.id,
        dmId: selectedDmId,
        authorId: uid,
        authorName: profile.displayName,
        authorUsername: profile.username,
        authorAvatar: profile.avatarUrl,
        content: text,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'dms', selectedDmId), {
        lastMessage: text.slice(0, 200),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      setMessageInput(text);
      handleFirestoreError(error, OperationType.CREATE, `dms/${selectedDmId}/messages/${msgRef.id}`);
    } finally {
      setSendingMessage(false);
    }
  };

  const handleDeleteRoomMessage = async (msgId: string) => {
    if (!selectedRoomId || !selectedTextChannelId) return;
    try {
      await deleteDoc(
        doc(db, 'rooms', selectedRoomId, 'channels', selectedTextChannelId, 'messages', msgId)
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `rooms/${selectedRoomId}/channels/${selectedTextChannelId}/messages/${msgId}`
      );
    }
  };

  const handleDeleteDmMessage = async (msgId: string) => {
    if (!selectedDmId) return;
    try {
      await deleteDoc(doc(db, 'dms', selectedDmId, 'messages', msgId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `dms/${selectedDmId}/messages/${msgId}`);
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    try {
      await deleteDoc(doc(db, 'rooms', roomId));
      if (selectedRoomId === roomId) {
        setSelectedRoomId(null);
        setActiveSpace('home');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `rooms/${roomId}`);
    }
  };

  const handleToggleAdminRole = async (targetUid: string, makeAdmin: boolean) => {
    if (!uid || !isAdmin) return;
    try {
      if (makeAdmin) {
        await setDoc(doc(db, 'admins', targetUid), {
          uid: targetUid,
          grantedBy: uid,
          createdAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(doc(db, 'admins', targetUid));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `admins/${targetUid}`);
    }
  };

  const handleBanUser = async (targetUid: string, reason: string) => {
    if (!uid || !isAdmin || targetUid === uid) return;
    try {
      await setDoc(doc(db, 'bans', targetUid), {
        uid: targetUid,
        reason: reason.trim().slice(0, 200),
        bannedBy: uid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `bans/${targetUid}`);
    }
  };

  const handleUnbanUser = async (targetUid: string) => {
    if (!uid || !isAdmin) return;
    try {
      await deleteDoc(doc(db, 'bans', targetUid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `bans/${targetUid}`);
    }
  };

  const selectedRoom = useMemo(() => rooms.find((r) => r.id === selectedRoomId) || null, [rooms, selectedRoomId]);
  const voiceChannelList = useMemo(() => channels.filter((c) => c.type === 'voice'), [channels]);
  const textChannelList = useMemo(() => channels.filter((c) => c.type === 'text'), [channels]);
  const activeTextChannel = useMemo(
    () => textChannelList.find((c) => c.id === selectedTextChannelId) || null,
    [textChannelList, selectedTextChannelId]
  );
  const activeVoiceStageChannel = useMemo(
    () => voiceChannelList.find((c) => c.id === selectedVoiceChannelId) || null,
    [voiceChannelList, selectedVoiceChannelId]
  );

  const selectedDmThread = useMemo(
    () => dmThreads.find((d) => d.id === selectedDmId) || null,
    [dmThreads, selectedDmId]
  );
  const selectedDmPeer = useMemo(() => {
    if (!selectedDmThread || !uid) return null;
    const peerUid = selectedDmThread.users.find((u) => u !== uid);
    return peerUid ? profileMap.get(peerUid) || null : null;
  }, [profileMap, selectedDmThread, uid]);

  const handleSelectVoiceChannel = useCallback(
    (ch: Channel) => {
      setSelectedVoiceChannelId(ch.id);
      setActiveSpace('room');
      setRoomStageMode('voice');
      setMobileTab('voice');
      if (selectedRoomId) {
        void voice.joinVoice(selectedRoomId, ch.id);
      }
    },
    [selectedRoomId, voice]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#121214] flex items-center justify-center">
        <div className="w-9 h-9 rounded-full border-2 border-[#5865F2] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LoginScreen
        lang={lang}
        theme={theme}
        signingIn={signingIn}
        authError={authError}
        onToggleLang={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onSignIn={handleSignIn}
      />
    );
  }

  if (myBan) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-[#121214] text-slate-900 dark:text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-[#1E1F24] border border-red-500/30 rounded-2xl p-6 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center mx-auto">
            <Ban className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold">{t.bannedTitle}</h1>
            <p className="text-sm text-slate-600 dark:text-zinc-400">{t.bannedDesc}</p>
          </div>
          {myBan.reason && (
            <div className="p-3 rounded-xl bg-red-500/5 border border-red-500/20 text-xs text-red-600 dark:text-red-300">
              {myBan.reason}
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 cursor-pointer"
          >
            {t.signOut}
          </button>
        </div>
      </div>
    );
  }

  const activeDmCallKey = selectedDmId ? `dm:${selectedDmId}` : '';
  const isInActiveDmCall = Boolean(voice.activeVoice && activeDmCallKey && voice.activeVoice.channelKey === activeDmCallKey);

  const activeRoomVoiceKey =
    selectedRoomId && selectedVoiceChannelId ? `${selectedRoomId}:${selectedVoiceChannelId}` : '';
  const isConnectedToViewedRoomVoice = Boolean(
    voice.activeVoice && activeRoomVoiceKey && voice.activeVoice.channelKey === activeRoomVoiceKey
  );

  const renderServerRail = () => (
    <aside className="w-[72px] shrink-0 bg-slate-200/80 dark:bg-[#121214] flex flex-col items-center py-2.5 gap-2 overflow-y-auto">
      {/* Home / Friends Button with MC Voice Image 2 Logo */}
      <div className="relative flex items-center justify-center w-full">
        {activeSpace === 'home' && (
          <span className="absolute start-0 w-1 h-9 rounded-e-full bg-slate-900 dark:bg-white" />
        )}
        <button
          type="button"
          onClick={() => {
            setActiveSpace('home');
            setSelectedDmId(null);
          }}
          title={t.friendsNav}
          className={`relative w-12 h-12 overflow-hidden transition-all cursor-pointer ${
            activeSpace === 'home'
              ? 'rounded-2xl ring-2 ring-[#5865F2]'
              : 'rounded-[24px] hover:rounded-2xl opacity-90 hover:opacity-100'
          }`}
        >
          <img src={APP_ASSETS.LOGO} alt="MC Voice" className="w-full h-full object-cover" />
        </button>
        {incomingPendingCount > 0 && (
          <span className="absolute -bottom-0.5 end-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F23F43] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#121214]">
            {incomingPendingCount}
          </span>
        )}
      </div>

      <div className="w-8 h-[1px] bg-slate-300 dark:bg-[#26262B] my-0.5" />

      {/* Community Servers / Rooms */}
      {rooms.map((room) => {
        const isCurrentRoom = activeSpace === 'room' && room.id === selectedRoomId;
        return (
          <div key={room.id} className="relative flex items-center justify-center w-full">
            {isCurrentRoom && (
              <span className="absolute start-0 w-1 h-9 rounded-e-full bg-slate-900 dark:bg-white" />
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedRoomId(room.id);
                setActiveSpace('room');
              }}
              title={room.name}
              className={`w-12 h-12 font-bold text-sm flex items-center justify-center transition-all cursor-pointer ${
                isCurrentRoom
                  ? 'rounded-2xl bg-[#5865F2] text-white'
                  : 'rounded-[24px] hover:rounded-2xl bg-white dark:bg-[#1E1F24] text-slate-800 dark:text-zinc-200 hover:bg-[#5865F2] hover:text-white'
              }`}
            >
              {room.iconText}
            </button>
          </div>
        );
      })}

      {/* Add Server / Room */}
      <button
        type="button"
        onClick={() => setShowCreateRoom(true)}
        title={t.createRoom}
        className="w-12 h-12 rounded-[24px] hover:rounded-2xl bg-white dark:bg-[#1E1F24] text-emerald-500 hover:bg-emerald-600 hover:text-white flex items-center justify-center transition-all cursor-pointer"
      >
        <Plus className="w-5 h-5" />
      </button>
    </aside>
  );

  const renderBottomUserDock = () =>
    profile && (
      <div className="h-[54px] px-2.5 bg-slate-200/70 dark:bg-[#18181C] border-t border-slate-200 dark:border-[#242428] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setShowProfileModal(true)}
          className="flex items-center gap-2 min-w-0 px-1.5 py-1 rounded-md hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-start cursor-pointer"
        >
          <div className="relative shrink-0">
            <AvatarImg
              src={profile.avatarUrl}
              alt={profile.displayName}
              fallbackText={profile.displayName}
              sizeClass="w-8 h-8"
            />
            <span className="absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-[#23A55A] ring-2 ring-slate-200 dark:ring-[#18181C]" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold truncate leading-tight">{profile.displayName}</p>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate leading-tight">
              {t.onlineStatus}
              {isAdmin ? ` · ${t.adminLabel}` : ''}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={voice.toggleMute}
            title={voice.muted ? t.unmuteMic : t.muteMic}
            className="w-8 h-8 rounded-md flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {voice.muted ? (
              <MicOff className="w-4 h-4 text-[#F23F43]" />
            ) : (
              <Mic className="w-4 h-4 text-slate-600 dark:text-zinc-300" />
            )}
          </button>
          <button
            type="button"
            onClick={voice.toggleDeafen}
            title={voice.deafened ? t.undeafen : t.deafen}
            className="w-8 h-8 rounded-md flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {voice.deafened ? (
              <HeadphoneOff className="w-4 h-4 text-[#F23F43]" />
            ) : (
              <Headphones className="w-4 h-4 text-slate-600 dark:text-zinc-300" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            title={t.editProfile}
            className="w-8 h-8 rounded-md flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    );

  const renderLeftSidebar = (isMobile = false) => (
    <aside
      className={`${
        isMobile ? 'flex-1' : 'w-[240px] shrink-0'
      } bg-slate-100 dark:bg-[#121214] border-e border-slate-200 dark:border-[#242428] flex flex-col min-h-0`}
    >
      {activeSpace === 'home' ? (
        <>
          {/* Find or start a conversation bar */}
          <div className="h-12 px-2.5 border-b border-slate-200 dark:border-[#242428] flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowFinderModal(true)}
              className="w-full h-7 px-2.5 rounded-md bg-slate-200/80 dark:bg-[#1E1F24] hover:bg-slate-200 dark:hover:bg-[#26282E] text-xs text-slate-600 dark:text-zinc-400 text-start truncate transition-colors cursor-pointer"
            >
              {t.findConversation}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-1">
            {/* Friends Nav Row */}
            <button
              type="button"
              onClick={() => {
                setSelectedDmId(null);
                if (isMobile) setMobileTab('chat');
              }}
              className={`w-full min-h-[40px] px-2.5 py-2 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer ${
                selectedDmId === null
                  ? 'bg-slate-200 dark:bg-[#242428] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-200/60 dark:hover:bg-[#1D1E22] hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              <span className="flex items-center gap-3">
                <Users className="w-4 h-4 shrink-0" />
                <span>{t.friendsNav}</span>
              </span>
              {incomingPendingCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#F23F43] text-white text-[11px] font-bold flex items-center justify-center">
                  {incomingPendingCount}
                </span>
              )}
            </button>

            {/* Voice Rooms Quick Jump */}
            <button
              type="button"
              onClick={() => {
                if (rooms.length > 0) {
                  setActiveSpace('room');
                  setRoomStageMode('voice');
                  if (isMobile) setMobileTab('voice');
                } else {
                  setShowCreateRoom(true);
                }
              }}
              className="w-full min-h-[40px] px-2.5 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-zinc-400 hover:bg-slate-200/60 dark:hover:bg-[#1D1E22] hover:text-slate-900 dark:hover:text-zinc-200 flex items-center gap-3 transition-colors cursor-pointer"
            >
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>{t.voiceRoomsNav}</span>
            </button>

            {/* Direct Messages Section */}
            <div className="pt-4 pb-1 px-2 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-zinc-400">
              <span>{t.directMessages}</span>
              <button
                type="button"
                onClick={() => setShowFinderModal(true)}
                className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
                title={t.findConversation}
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {dmThreads.map((dm) => {
              const peerUid = dm.users.find((u) => u !== uid);
              const peer = peerUid ? profileMap.get(peerUid) : null;
              if (!peer) return null;
              const isSelected = selectedDmId === dm.id;
              const isOnline = onlineUidSet.has(peer.uid);

              return (
                <button
                  key={dm.id}
                  type="button"
                  onClick={() => {
                    setSelectedDmId(dm.id);
                    if (isMobile) setMobileTab('chat');
                  }}
                  className={`w-full min-h-[42px] px-2 py-1.5 rounded-lg flex items-center gap-2.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-200 dark:bg-[#242428] text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-200/60 dark:hover:bg-[#1D1E22] hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <div className="relative shrink-0">
                    <AvatarImg src={peer.avatarUrl} alt={peer.displayName} sizeClass="w-8 h-8" />
                    <span
                      className={`absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-slate-100 dark:ring-[#121214] ${
                        isOnline ? 'bg-[#23A55A]' : 'bg-zinc-500'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 text-start">
                    <p className="text-sm font-medium truncate">{peer.displayName}</p>
                    {dm.lastMessage && (
                      <p className="text-[11px] text-slate-500 dark:text-zinc-500 truncate">
                        {dm.lastMessage}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {/* Room Channels Header */}
          <div className="h-12 px-4 border-b border-slate-200 dark:border-[#242428] flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">{selectedRoom ? selectedRoom.name : t.appName}</h2>
              {selectedRoom && (
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                  {CATEGORY_LABELS[selectedRoom.category][lang]}
                </p>
              )}
            </div>
            {selectedRoom && (selectedRoom.ownerId === uid || isAdmin) && (
              <button
                type="button"
                onClick={() => setShowCreateChannel(true)}
                className="w-8 h-8 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 text-slate-500 dark:text-zinc-300 flex items-center justify-center cursor-pointer"
                title={t.createChannel}
              >
                <Plus className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-2 py-3 space-y-5">
            {selectedRoom ? (
              <>
                <div className="space-y-1">
                  <div className="px-2 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                    <span>{t.voiceChannels}</span>
                  </div>
                  {voiceChannelList.map((ch) => {
                    const key = `${selectedRoom.id}:${ch.id}`;
                    const participants = voice.voiceChannels[key] || [];
                    const isJoined = voice.activeVoice?.channelKey === key;
                    return (
                      <div key={ch.id} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => handleSelectVoiceChannel(ch)}
                          className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isJoined
                              ? 'bg-[#23A55A]/15 text-[#23A55A] font-semibold'
                              : selectedVoiceChannelId === ch.id && roomStageMode === 'voice'
                                ? 'bg-slate-200 dark:bg-[#242428] text-slate-900 dark:text-white'
                                : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-200/60 dark:hover:bg-[#1D1E22]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Volume2 className="w-4 h-4 shrink-0" />
                            <span className="truncate">{ch.name}</span>
                          </span>
                          {participants.length > 0 && (
                            <span className="text-xs font-mono">{participants.length}</span>
                          )}
                        </button>
                        {participants.length > 0 && (
                          <div className="ps-6 space-y-1">
                            {participants.map((p) => (
                              <div key={p.uid} className="flex items-center justify-between gap-2 py-1 px-2 text-xs">
                                <div className="flex items-center gap-2 min-w-0">
                                  <AvatarImg src={p.avatarUrl} alt={p.displayName} sizeClass="w-5 h-5" />
                                  <span className="truncate text-slate-700 dark:text-zinc-300">{p.displayName}</span>
                                </div>
                                {p.muted && <MicOff className="w-3 h-3 text-[#F23F43] shrink-0" />}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1">
                  <div className="px-2 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                    {t.textChannels}
                  </div>
                  {textChannelList.map((ch) => {
                    const active = ch.id === selectedTextChannelId && roomStageMode === 'chat';
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          setSelectedTextChannelId(ch.id);
                          setRoomStageMode('chat');
                          if (isMobile) setMobileTab('chat');
                        }}
                        className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-sm flex items-center gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-200 dark:bg-[#242428] text-slate-900 dark:text-white font-medium'
                            : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-200/60 dark:hover:bg-[#1D1E22]'
                        }`}
                      >
                        <Hash className="w-4 h-4 shrink-0" />
                        <span className="truncate">{ch.name}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="p-3 text-center space-y-3">
                <p className="text-xs text-slate-500 dark:text-zinc-400">{t.noRoomsDesc}</p>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedStarterRooms}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t.seedStarterRooms}</span>
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Voice Connected Quick Strip */}
      {voice.activeVoice && (
        <div className="px-3 py-2 bg-[#16291E] border-t border-[#23A55A]/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#23A55A] min-w-0">
            <span className="w-2 h-2 rounded-full bg-[#23A55A] shrink-0" />
            <span className="truncate">{t.connectedVoice}</span>
          </div>
          <button
            type="button"
            onClick={voice.leaveVoice}
            title={t.leaveVoice}
            className="p-1.5 rounded-md hover:bg-red-500/20 text-[#F23F43] cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
          </button>
        </div>
      )}

      {renderBottomUserDock()}
    </aside>
  );

  const renderFriendsMain = () => {
    const displayedFriends =
      friendsTab === 'online'
        ? acceptedFriends.filter((f) => onlineUidSet.has(f.peerUid))
        : acceptedFriends;

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#1A1A1E]">
        {/* Top Friends Toolbar matching Discord screenshot */}
        <header className="h-12 px-4 border-b border-slate-200 dark:border-[#242428] flex items-center gap-3 overflow-x-auto shrink-0">
          <div className="flex items-center gap-2 text-sm font-semibold whitespace-nowrap shrink-0">
            <Users className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
            <span>{t.friendsNav}</span>
          </div>

          <div className="h-5 w-px bg-slate-200 dark:bg-[#2E2F36] shrink-0" />

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setFriendsTab('online')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                friendsTab === 'online'
                  ? 'bg-slate-200 dark:bg-[#2B2D33] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#232428]'
              }`}
            >
              {t.friendsOnlineTab}
            </button>
            <button
              type="button"
              onClick={() => setFriendsTab('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                friendsTab === 'all'
                  ? 'bg-slate-200 dark:bg-[#2B2D33] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#232428]'
              }`}
            >
              {t.friendsAllTab}
            </button>
            <button
              type="button"
              onClick={() => setFriendsTab('pending')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                friendsTab === 'pending'
                  ? 'bg-slate-200 dark:bg-[#2B2D33] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-[#232428]'
              }`}
            >
              <span>{t.friendsPendingTab}</span>
              {pendingFriendships.length > 0 && (
                <span className="min-w-[16px] h-4 px-1 rounded-full bg-[#F23F43] text-white text-[10px] font-bold flex items-center justify-center">
                  {pendingFriendships.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setFriendsTab('add')}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                friendsTab === 'add'
                  ? 'bg-[#23A55A]/20 text-[#23A55A]'
                  : 'bg-[#5865F2] hover:bg-[#4752C4] text-white'
              }`}
            >
              {t.addFriendTab}
            </button>
          </div>
        </header>

        {/* Friends Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {friendsTab === 'add' ? (
            <div className="max-w-xl space-y-4">
              <div>
                <h2 className="text-base font-bold">{t.addFriendTitle}</h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">{t.addFriendSubtitle}</p>
              </div>
              <form
                onSubmit={handleSendFriendRequest}
                className="flex flex-col sm:flex-row gap-2 p-2 rounded-xl bg-slate-100 dark:bg-[#121214] border border-slate-200 dark:border-[#2B2D33] focus-within:border-[#5865F2]"
              >
                <input
                  type="text"
                  dir="ltr"
                  value={friendUsernameInput}
                  onChange={(e) => setFriendUsernameInput(e.target.value)}
                  placeholder={t.addFriendPlaceholder}
                  className="flex-1 min-h-[40px] px-3 bg-transparent text-sm focus:outline-none font-mono"
                />
                <button
                  type="submit"
                  disabled={sendingFriendReq || !friendUsernameInput.trim()}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  {sendingFriendReq ? '...' : t.sendFriendRequest}
                </button>
              </form>
              {friendFeedback && (
                <p
                  className={`text-xs font-medium ${
                    friendFeedback.type === 'ok' ? 'text-[#23A55A]' : 'text-[#F23F43]'
                  }`}
                >
                  {friendFeedback.text}
                </p>
              )}
            </div>
          ) : friendsTab === 'pending' ? (
            pendingFriendships.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-zinc-400">
                {t.noPendingRequests}
              </div>
            ) : (
              <div className="max-w-2xl divide-y divide-slate-200 dark:divide-[#26262B]">
                {pendingFriendships.map(({ friendship, peer, incoming }) => (
                  <div key={friendship.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarImg
                        src={peer?.avatarUrl}
                        alt={peer?.displayName || 'User'}
                        sizeClass="w-10 h-10"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{peer?.displayName || 'Member'}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">
                          {incoming ? t.incomingRequest : t.outgoingRequest}
                          {peer ? ` · @${peer.username}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {incoming && (
                        <button
                          type="button"
                          onClick={() => handleAcceptFriend(friendship.id)}
                          className="w-9 h-9 rounded-full bg-slate-200 dark:bg-[#26262B] hover:bg-[#23A55A] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                          title={t.accept}
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveFriendship(friendship.id)}
                        className="w-9 h-9 rounded-full bg-slate-200 dark:bg-[#26262B] hover:bg-[#F23F43] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                        title={t.decline}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : displayedFriends.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center text-sm text-slate-500 dark:text-zinc-400 px-4">
              {friendsTab === 'online' ? t.noFriendsOnline : t.noFriendsAll}
            </div>
          ) : (
            <div className="max-w-2xl divide-y divide-slate-200 dark:divide-[#26262B]">
              {displayedFriends.map(({ friendship, peer }) => {
                if (!peer) return null;
                const online = onlineUidSet.has(peer.uid);
                return (
                  <div key={friendship.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <AvatarImg src={peer.avatarUrl} alt={peer.displayName} sizeClass="w-10 h-10" />
                        <span
                          className={`absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full ring-2 ring-white dark:ring-[#1A1A1E] ${
                            online ? 'bg-[#23A55A]' : 'bg-zinc-500'
                          }`}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{peer.displayName}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                          @{peer.username} · {online ? t.onlineStatus : t.offlineStatus}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openOrCreateDm(peer.uid, false)}
                        title={t.messageAction}
                        className="w-9 h-9 rounded-full bg-slate-200 dark:bg-[#26262B] hover:bg-slate-300 dark:hover:bg-[#313339] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openOrCreateDm(peer.uid, true)}
                        title={t.voiceCallAction}
                        className="w-9 h-9 rounded-full bg-slate-200 dark:bg-[#26262B] hover:bg-[#23A55A] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <PhoneCall className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderDmMain = () => {
    if (!selectedDmPeer || !selectedDmId) return renderFriendsMain();
    const isOnline = onlineUidSet.has(selectedDmPeer.uid);
    const dmParticipants = voice.voiceChannels[activeDmCallKey] || [];
    const isRingingThisDm = Boolean(
      voice.outgoingCall &&
        voice.outgoingCall.dmId === selectedDmId &&
        voice.outgoingCall.status === 'ringing'
    );
    const callNotice =
      voice.lastCallNotice && voice.lastCallNotice.dmId === selectedDmId
        ? voice.lastCallNotice
        : null;
    const isPeerTyping = Boolean(voice.typingPeers[`${selectedDmId}:${selectedDmPeer.uid}`]);

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#1A1A1E]">
        <header className="h-12 px-4 border-b border-slate-200 dark:border-[#242428] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              <AvatarImg src={selectedDmPeer.avatarUrl} alt={selectedDmPeer.displayName} sizeClass="w-7 h-7" />
              <span
                className={`absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#1A1A1E] ${
                  isOnline ? 'bg-[#23A55A]' : 'bg-zinc-500'
                }`}
              />
            </div>
            <span className="text-sm font-bold truncate">{selectedDmPeer.displayName}</span>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-zinc-400 font-mono truncate" dir="ltr">
              @{selectedDmPeer.username}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              if (isRingingThisDm) {
                voice.cancelOutgoingCall();
              } else if (isInActiveDmCall) {
                voice.leaveVoice();
              } else {
                void voice.ringFriend(selectedDmId, selectedDmPeer.uid);
              }
            }}
            className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isRingingThisDm || isInActiveDmCall
                ? 'bg-[#F23F43] hover:bg-[#D83438] text-white'
                : 'bg-[#23A55A] hover:bg-[#1E8E4C] text-white'
            }`}
          >
            {isRingingThisDm ? (
              <>
                <PhoneOff className="w-3.5 h-3.5" />
                <span>{t.cancelCall}</span>
              </>
            ) : isInActiveDmCall ? (
              <>
                <PhoneOff className="w-3.5 h-3.5" />
                <span>{t.leaveVoice}</span>
              </>
            ) : (
              <>
                <PhoneCall className="w-3.5 h-3.5" />
                <span>{t.voiceCallAction}</span>
              </>
            )}
          </button>
        </header>

        {/* Outgoing Ringing Banner */}
        {isRingingThisDm && (
          <div className="px-4 py-2.5 bg-[#5865F2]/10 border-b border-[#5865F2]/25 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#23A55A]/20 text-[#23A55A] flex items-center justify-center shrink-0 animate-pulse">
                <PhoneCall className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold truncate">
                  {t.ringingPeer} {selectedDmPeer.displayName}...
                </p>
                <p className="text-[11px] text-slate-600 dark:text-zinc-400 truncate">
                  {voice.outgoingCall?.calleeOnline === false ? t.peerOfflineNotice : t.waitingAnswer}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={voice.cancelOutgoingCall}
              className="px-3 py-1.5 rounded-lg bg-[#F23F43] text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              {t.cancelCall}
            </button>
          </div>
        )}

        {/* Missed / Declined Notice */}
        {callNotice && !isInActiveDmCall && !isRingingThisDm && (
          <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between gap-3 text-xs text-amber-700 dark:text-amber-300 shrink-0">
            <span>
              {callNotice.reason === 'declined' ? t.callDeclinedNotice : t.callMissedNotice}
            </span>
            <button
              type="button"
              onClick={voice.clearCallNotice}
              className="p-1 hover:opacity-75 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Live Voice Stage + Chat Split */}
        {(isInActiveDmCall || dmParticipants.length > 0) && (
          <div className="border-b border-slate-200 dark:border-[#242428] max-h-[260px] overflow-hidden shrink-0">
            {isInActiveDmCall && (
              <div className="px-4 py-1 bg-[#23A55A]/10 text-[#23A55A] text-[11px] font-medium flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#23A55A] animate-pulse" />
                <span>{t.liveCallChatHint}</span>
              </div>
            )}
            <VoiceStage
              compact
              lang={lang}
              channel={{
                id: selectedDmId,
                roomId: 'dm',
                name: `${t.directCallLabel} · ${selectedDmPeer.displayName}`,
                type: 'voice',
                ownerId: uid || '',
              }}
              participants={dmParticipants}
              currentUid={uid || ''}
              isConnectedHere={isInActiveDmCall}
              muted={voice.muted}
              deafened={voice.deafened}
              videoEnabled={voice.videoEnabled}
              micDenied={voice.micDenied}
              localStream={voice.localStream}
              remoteStreams={voice.remoteStreams}
              onJoin={() => void voice.ringFriend(selectedDmId, selectedDmPeer.uid)}
              onLeave={voice.leaveVoice}
              onToggleMute={voice.toggleMute}
              onToggleDeafen={voice.toggleDeafen}
              onToggleVideo={voice.toggleVideo}
            />
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {dmMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 dark:text-zinc-400 space-y-2 py-8">
              <AvatarImg src={selectedDmPeer.avatarUrl} alt={selectedDmPeer.displayName} sizeClass="w-16 h-16" />
              <p className="text-base font-bold text-slate-900 dark:text-white">{selectedDmPeer.displayName}</p>
              <p className="text-xs font-mono" dir="ltr">
                @{selectedDmPeer.username}
              </p>
              <p className="text-xs">{t.noMessages}</p>
            </div>
          ) : (
            dmMessages.map((msg) => (
              <div
                key={msg.id}
                className="group flex items-start gap-3 hover:bg-slate-100/70 dark:hover:bg-[#222328]/70 px-3 py-1.5 -mx-3 rounded-xl"
              >
                <AvatarImg src={msg.authorAvatar} alt={msg.authorName} sizeClass="w-9 h-9 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold">{msg.authorName}</span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {formatMessageTime(msg.createdAt, lang)}
                      </span>
                    </div>
                    {msg.authorId === uid && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDmMessage(msg.id)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-[#F23F43] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-slate-800 dark:text-zinc-200 whitespace-pre-wrap break-words mt-0.5">
                    {msg.content}
                  </p>
                </div>
              </div>
            ))
          )}
          <div ref={chatEndRef} />
        </div>

        <form
          onSubmit={handleSendDmMessage}
          className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-[#242428] bg-slate-50 dark:bg-[#1A1A1E] shrink-0"
        >
          {isPeerTyping && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400 mb-1.5 px-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#23A55A] animate-ping" />
              <span>
                {selectedDmPeer.displayName} {t.typingNow}
              </span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={VALIDATION_LIMITS.MESSAGE_MAX}
              value={messageInput}
              onChange={(e) => {
                const val = e.target.value;
                setMessageInput(val);
                const now = Date.now();
                if (!val.trim()) {
                  voice.sendTyping(selectedDmId, selectedDmPeer.uid, false);
                  lastTypingSentRef.current = 0;
                } else if (now - lastTypingSentRef.current > 1200) {
                  lastTypingSentRef.current = now;
                  voice.sendTyping(selectedDmId, selectedDmPeer.uid, true);
                }
              }}
              placeholder={`${t.typeMessage} @${selectedDmPeer.username}`}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-slate-200/70 dark:bg-[#242428] text-sm focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
            />
            <button
              type="submit"
              disabled={sendingMessage || !messageInput.trim()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    );
  };

  const renderRoomMain = () => (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#1A1A1E]">
      <header className="h-12 px-4 border-b border-slate-200 dark:border-[#242428] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {roomStageMode === 'voice' && activeVoiceStageChannel ? (
            <>
              <Volume2 className="w-4 h-4 text-[#23A55A] shrink-0" />
              <span className="text-sm font-bold truncate">{activeVoiceStageChannel.name}</span>
            </>
          ) : activeTextChannel ? (
            <>
              <Hash className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-sm font-bold truncate">{activeTextChannel.name}</span>
            </>
          ) : (
            <span className="text-sm font-bold">{selectedRoom?.name || t.appName}</span>
          )}
        </div>

        {selectedRoom && (
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#121214]">
            <button
              type="button"
              onClick={() => setRoomStageMode('chat')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                roomStageMode === 'chat'
                  ? 'bg-white dark:bg-[#242428] text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              {t.chatTab}
            </button>
            <button
              type="button"
              onClick={() => setRoomStageMode('voice')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                roomStageMode === 'voice'
                  ? 'bg-white dark:bg-[#242428] text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-zinc-400'
              }`}
            >
              {t.voiceTab}
            </button>
          </div>
        )}
      </header>

      {rooms.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-sm text-center space-y-4">
            <img src={APP_ASSETS.LOGO} alt="MC Voice" className="w-16 h-16 rounded-2xl mx-auto object-cover" />
            <h2 className="text-lg font-bold">{t.noRoomsTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">{t.noRoomsDesc}</p>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedStarterRooms}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-sm font-semibold cursor-pointer"
            >
              {seeding ? '...' : t.seedStarterRooms}
            </button>
          </div>
        </div>
      ) : roomStageMode === 'voice' ? (
        <VoiceStage
          lang={lang}
          channel={activeVoiceStageChannel}
          participants={activeRoomVoiceKey ? voice.voiceChannels[activeRoomVoiceKey] || [] : []}
          currentUid={uid || ''}
          isConnectedHere={isConnectedToViewedRoomVoice}
          muted={voice.muted}
          deafened={voice.deafened}
          videoEnabled={voice.videoEnabled}
          micDenied={voice.micDenied}
          localStream={voice.localStream}
          remoteStreams={voice.remoteStreams}
          onJoin={() => {
            if (selectedRoomId && activeVoiceStageChannel) {
              void voice.joinVoice(selectedRoomId, activeVoiceStageChannel.id);
            }
          }}
          onLeave={voice.leaveVoice}
          onToggleMute={voice.toggleMute}
          onToggleDeafen={voice.toggleDeafen}
          onToggleVideo={voice.toggleVideo}
        />
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
            {roomMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-500 dark:text-zinc-400 text-sm">
                {t.noMessages}
              </div>
            ) : (
              roomMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="group flex items-start gap-3 hover:bg-slate-100/70 dark:hover:bg-[#222328]/70 px-3 py-1.5 -mx-3 rounded-xl"
                >
                  <AvatarImg src={msg.authorAvatar} alt={msg.authorName} sizeClass="w-9 h-9 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold">{msg.authorName}</span>
                        <span className="text-xs text-slate-500 font-mono" dir="ltr">
                          @{msg.authorUsername}
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono">
                          {formatMessageTime(msg.createdAt, lang)}
                        </span>
                      </div>
                      {(msg.authorId === uid || selectedRoom?.ownerId === uid || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRoomMessage(msg.id)}
                          className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-[#F23F43] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-slate-800 dark:text-zinc-200 whitespace-pre-wrap break-words mt-0.5">
                      {msg.content}
                    </p>
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {activeTextChannel && (
            <form
              onSubmit={handleSendRoomMessage}
              className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-[#242428]"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={VALIDATION_LIMITS.MESSAGE_MAX}
                  value={messageInput}
                  onChange={(e) => setMessageInput(e.target.value)}
                  placeholder={`${t.typeMessage} #${activeTextChannel.name}`}
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-slate-200/70 dark:bg-[#242428] text-sm focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
                />
                <button
                  type="submit"
                  disabled={sendingMessage || !messageInput.trim()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );

  const renderActiveNowPanel = () => {
    const otherOnline = voice.onlineUsers.filter((u) => u.uid !== uid);
    return (
      <aside className="flex-1 lg:flex-none lg:w-[320px] xl:w-[340px] bg-white dark:bg-[#1A1A1E] border-s border-slate-200 dark:border-[#242428] p-4 overflow-y-auto">
        <h2 className="text-base font-bold mb-4">{t.activeNow}</h2>

        {activeVoicePeersAll.length === 0 && otherOnline.length === 0 ? (
          <div className="rounded-xl bg-slate-100 dark:bg-[#222327] border border-slate-200 dark:border-[#2C2D33] p-5 text-center space-y-2">
            <p className="text-sm font-semibold">{t.activeNowEmptyTitle}</p>
            <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
              {t.activeNowEmptyDesc}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {activeVoicePeersAll.map(({ channelKey, roomId, channelId, participant }) => {
              const roomName = rooms.find((r) => r.id === roomId)?.name || t.inVoiceChannel;
              return (
                <div
                  key={channelKey + participant.uid}
                  className="rounded-xl bg-slate-100 dark:bg-[#222327] border border-slate-200 dark:border-[#2C2D33] p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarImg
                        src={participant.avatarUrl}
                        alt={participant.displayName}
                        sizeClass="w-9 h-9"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{participant.displayName}</p>
                        <p className="text-xs text-[#23A55A] truncate">
                          {t.inVoiceChannel} · {roomName}
                        </p>
                      </div>
                    </div>
                    {roomId !== 'dm' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRoomId(roomId);
                          setSelectedVoiceChannelId(channelId);
                          setActiveSpace('room');
                          setRoomStageMode('voice');
                          void voice.joinVoice(roomId, channelId);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        {t.joinCall}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {otherOnline.map((u) => (
              <div
                key={u.uid}
                className="rounded-xl bg-slate-100 dark:bg-[#222327] border border-slate-200 dark:border-[#2C2D33] p-3.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative shrink-0">
                    <AvatarImg src={u.avatarUrl} alt={u.displayName} sizeClass="w-9 h-9" />
                    <span className="absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-[#23A55A] ring-2 ring-[#222327]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{u.displayName}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400 font-mono truncate" dir="ltr">
                      @{u.username}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openOrCreateDm(u.uid, false)}
                    title={t.messageAction}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-[#2D2F36] hover:bg-[#5865F2] hover:text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    {t.messageAction}
                  </button>
                  <button
                    type="button"
                    onClick={() => openOrCreateDm(u.uid, true)}
                    title={t.voiceCallAction}
                    className="w-8 h-8 rounded-lg bg-[#23A55A]/15 text-[#23A55A] hover:bg-[#23A55A] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </aside>
    );
  };

  return (
    <div className="h-dvh w-full overflow-hidden bg-slate-100 dark:bg-[#121214] text-slate-900 dark:text-zinc-100 flex flex-col">
      {/* Persistent global remote audio playback across all tabs & screens */}
      {voice.activeVoice &&
        Object.entries(voice.remoteStreams).map(([peerUid, stream]) => (
          <RemoteAudioSink key={peerUid} stream={stream} deafened={voice.deafened} />
        ))}
      {/* Desktop Top Window Header Bar matching Discord screenshot */}
      <div className="hidden md:flex h-8 px-4 bg-slate-200/70 dark:bg-[#121214] border-b border-slate-200 dark:border-[#242428] items-center justify-between shrink-0">
        <div className="w-20" />
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200">
          {activeSpace === 'home' ? (
            <>
              <Users className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
              <span>{selectedDmPeer ? selectedDmPeer.displayName : t.friendsNav}</span>
            </>
          ) : (
            <>
              <Volume2 className="w-3.5 h-3.5 text-slate-500 dark:text-zinc-400" />
              <span>{selectedRoom ? selectedRoom.name : t.appName}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowAdminPanel(true)}
              className="px-2 py-0.5 rounded text-[11px] font-semibold text-[#5865F2] hover:bg-[#5865F2]/10 flex items-center gap-1 cursor-pointer"
            >
              <Shield className="w-3 h-3" />
              <span>{t.adminPanel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
            className="px-2 py-0.5 rounded text-[11px] font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <Globe className="w-3 h-3" />
            <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className="p-1 rounded text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            title={theme === 'dark' ? t.lightTheme : t.darkTheme}
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* DESKTOP 4-COLUMN WORKSPACE */}
      <div className="hidden md:flex flex-1 min-h-0">
        {renderServerRail()}
        {renderLeftSidebar(false)}
        <main className="flex-1 flex min-w-0 min-h-0">
          {activeSpace === 'home' ? renderDmMain() : renderRoomMain()}
        </main>
        {renderActiveNowPanel()}
      </div>

      {/* MOBILE WORKSPACE (< md) */}
      <div className="flex md:hidden flex-col flex-1 min-h-0">
        <header className="h-[50px] px-4 bg-white dark:bg-[#121214] border-b border-slate-200 dark:border-[#242428] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src={APP_ASSETS.LOGO} alt="MC Voice" className="w-7 h-7 rounded-lg object-cover shrink-0" />
            <span className="text-sm font-bold truncate">
              {activeSpace === 'home'
                ? selectedDmPeer?.displayName || t.friendsNav
                : selectedRoom?.name || t.appName}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowAdminPanel(true)}
                title={t.adminPanel}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#5865F2]"
              >
                <Shield className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
              className="min-h-[40px] px-2 text-xs text-slate-500 dark:text-zinc-300"
            >
              {lang === 'ar' ? 'EN' : 'ع'}
            </button>
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 dark:text-zinc-300"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {profile && (
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <AvatarImg src={profile.avatarUrl} alt={profile.displayName} sizeClass="w-8 h-8" />
              </button>
            )}
          </div>
        </header>

        <div className="flex-1 min-h-0 flex overflow-hidden">
          {mobileTab === 'home' ? (
            <div className="flex flex-1 min-h-0">
              {renderServerRail()}
              {renderLeftSidebar(true)}
            </div>
          ) : mobileTab === 'chat' ? (
            activeSpace === 'home' ? renderDmMain() : renderRoomMain()
          ) : mobileTab === 'voice' ? (
            <VoiceStage
              lang={lang}
              channel={
                selectedDmId && activeSpace === 'home'
                  ? {
                      id: selectedDmId,
                      roomId: 'dm',
                      name: selectedDmPeer?.displayName || t.directCallLabel,
                      type: 'voice',
                      ownerId: uid || '',
                    }
                  : activeVoiceStageChannel
              }
              participants={
                selectedDmId && activeSpace === 'home'
                  ? voice.voiceChannels[activeDmCallKey] || []
                  : activeRoomVoiceKey
                    ? voice.voiceChannels[activeRoomVoiceKey] || []
                    : []
              }
              currentUid={uid || ''}
              isConnectedHere={
                selectedDmId && activeSpace === 'home' ? isInActiveDmCall : isConnectedToViewedRoomVoice
              }
              muted={voice.muted}
              deafened={voice.deafened}
              videoEnabled={voice.videoEnabled}
              micDenied={voice.micDenied}
              localStream={voice.localStream}
              remoteStreams={voice.remoteStreams}
              onJoin={() => {
                if (selectedDmId && activeSpace === 'home') {
                  void voice.joinVoice('dm', selectedDmId);
                } else if (selectedRoomId && activeVoiceStageChannel) {
                  void voice.joinVoice(selectedRoomId, activeVoiceStageChannel.id);
                }
              }}
              onLeave={voice.leaveVoice}
              onToggleMute={voice.toggleMute}
              onToggleDeafen={voice.toggleDeafen}
              onToggleVideo={voice.toggleVideo}
            />
          ) : (
            renderActiveNowPanel()
          )}
        </div>

        <nav className="h-14 border-t border-slate-200 dark:border-[#242428] bg-white dark:bg-[#121214] grid grid-cols-4 shrink-0">
          <button
            type="button"
            onClick={() => setMobileTab('home')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              mobileTab === 'home' ? 'text-[#5865F2]' : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <Users className="w-5 h-5" />
            <span>{t.serversTab}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('chat')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              mobileTab === 'chat' ? 'text-[#5865F2]' : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span>{t.chatTab}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('voice')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              mobileTab === 'voice'
                ? 'text-[#23A55A]'
                : voice.activeVoice
                  ? 'text-[#23A55A]'
                  : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <Volume2 className="w-5 h-5" />
            <span>{t.voiceTab}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('active')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              mobileTab === 'active' ? 'text-[#5865F2]' : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            <UserPlus className="w-5 h-5" />
            <span>{t.membersTab}</span>
          </button>
        </nav>
      </div>

      {/* Find or Start a Conversation Modal */}
      {showFinderModal && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#1E1F24] border border-slate-200 dark:border-[#2C2D33] rounded-2xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-[#2C2D33] flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={finderQuery}
                onChange={(e) => setFinderQuery(e.target.value)}
                placeholder={t.searchMembers}
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowFinderModal(false)}
                className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1">
              {directoryProfiles
                .filter(
                  (m) =>
                    m.uid !== uid &&
                    (!finderQuery.trim() ||
                      m.displayName.toLowerCase().includes(finderQuery.toLowerCase()) ||
                      m.username.toLowerCase().includes(finderQuery.toLowerCase()))
                )
                .map((m) => (
                  <button
                    key={m.uid}
                    type="button"
                    onClick={() => openOrCreateDm(m.uid, false)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#2B2D33] flex items-center justify-between gap-2 text-start cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarImg src={m.avatarUrl} alt={m.displayName} sizeClass="w-8 h-8" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{m.displayName}</p>
                        <p className="text-xs text-slate-500 font-mono truncate" dir="ltr">
                          @{m.username}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-[#5865F2] font-medium shrink-0">{t.messageAction}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Profile Setup / Settings Modal */}
      {profileLoaded && showProfileModal && firebaseUser && (
        <ProfileSetupModal
          lang={lang}
          theme={theme}
          isFirstSetup={!profile}
          uid={firebaseUser.uid}
          googlePhotoUrl={firebaseUser.photoURL || ''}
          googleDisplayName={firebaseUser.displayName || ''}
          existingProfile={profile}
          onSave={handleSaveProfile}
          onSignOut={handleSignOut}
          onClose={profile ? () => setShowProfileModal(false) : undefined}
        />
      )}

      {showCreateRoom && (
        <CreateRoomModal
          lang={lang}
          onCreate={handleCreateRoom}
          onClose={() => setShowCreateRoom(false)}
        />
      )}

      {showCreateChannel && (
        <CreateChannelModal
          lang={lang}
          onCreate={handleCreateChannel}
          onClose={() => setShowCreateChannel(false)}
        />
      )}

      {isAdmin && !myBan && showAdminPanel && uid && (
        <AdminPanelModal
          lang={lang}
          currentUid={uid}
          rooms={rooms}
          profiles={directoryProfiles}
          adminUidSet={adminUidSet}
          bansMap={bansMap}
          onDeleteRoom={handleDeleteRoom}
          onToggleAdmin={handleToggleAdminRole}
          onBanUser={handleBanUser}
          onUnbanUser={handleUnbanUser}
          onClose={() => setShowAdminPanel(false)}
        />
      )}

      {/* Global Real-Time Incoming Call Popup */}
      {voice.incomingCall && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-[#1E1F24] border border-emerald-500/40 rounded-2xl p-6 text-center space-y-5 shadow-2xl">
            <div className="relative w-20 h-20 mx-auto">
              <span className="absolute inset-0 rounded-full bg-emerald-500/30 animate-ping" />
              <div className="relative rounded-full ring-4 ring-emerald-500 overflow-hidden w-20 h-20">
                <AvatarImg
                  src={voice.incomingCall.caller.avatarUrl}
                  alt={voice.incomingCall.caller.displayName}
                  fallbackText={voice.incomingCall.caller.displayName}
                  sizeClass="w-20 h-20"
                />
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-semibold text-emerald-500">{t.incomingCallTitle}</p>
              <h3 className="text-lg font-bold truncate">{voice.incomingCall.caller.displayName}</h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 font-mono" dir="ltr">
                @{voice.incomingCall.caller.username}
              </p>
              <p className="text-xs text-slate-600 dark:text-zinc-300 pt-1">
                {voice.incomingCall.caller.displayName} {t.incomingCallDesc}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={voice.declineIncomingCall}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F23F43] hover:bg-[#D83438] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>{t.declineCall}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleAcceptIncomingCall()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#23A55A] hover:bg-[#1E8E4C] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <PhoneCall className="w-4 h-4" />
                <span>{t.acceptCall}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MCVoiceWorkspace />
    </ErrorBoundary>
  );
}
