export type AppLanguage = 'ar' | 'en';
export type AppTheme = 'dark' | 'light';
export type RoomCategory = 'general' | 'gaming' | 'music' | 'tech' | 'study';
export type ChannelType = 'voice' | 'text';
export type FriendshipStatus = 'pending' | 'accepted';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const VALIDATION_LIMITS = {
  UID_REGEX: /^[a-zA-Z0-9_-]+$/,
  ROOM_ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  USERNAME_REGEX: /^[a-zA-Z0-9_]+$/,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 40,
  USERNAME_MIN: 3,
  USERNAME_MAX: 24,
  AVATAR_URL_MAX: 512,
  BIO_MAX: 160,
  ROOM_NAME_MIN: 2,
  ROOM_NAME_MAX: 48,
  ROOM_DESC_MAX: 200,
  ICON_TEXT_MIN: 1,
  ICON_TEXT_MAX: 4,
  CHANNEL_NAME_MIN: 1,
  CHANNEL_NAME_MAX: 40,
  MESSAGE_MIN: 1,
  MESSAGE_MAX: 1000,
} as const;

export interface UserPrivate {
  uid: string;
  email: string;
  preferredLang: AppLanguage;
  theme: AppTheme;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  bio: string;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Friendship {
  id: string;
  users: [string, string];
  user1: string;
  user2: string;
  requesterId: string;
  status: FriendshipStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DmThread {
  id: string;
  users: [string, string];
  lastMessage: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DmMessage {
  id: string;
  dmId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  content: string;
  createdAt?: { seconds: number; nanoseconds: number } | Date | null;
}

export interface Room {
  id: string;
  name: string;
  description: string;
  category: RoomCategory;
  iconText: string;
  ownerId: string;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Channel {
  id: string;
  roomId: string;
  name: string;
  type: ChannelType;
  ownerId: string;
  createdAt?: unknown;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  channelId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  content: string;
  createdAt?: { seconds: number; nanoseconds: number } | Date | null;
}

export interface VoiceParticipant {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  roomId: string;
  channelId: string;
  muted: boolean;
  deafened: boolean;
  videoEnabled: boolean;
  speaking: boolean;
  joinedAt: number;
}

export interface OnlineUserSummary {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string;
}

export interface BanRecord {
  uid: string;
  reason: string;
  bannedBy: string;
  createdAt?: unknown;
}

export type CallEndReason = 'declined' | 'cancelled' | 'missed' | 'ended';

export interface CallSession {
  dmId: string;
  caller: OnlineUserSummary;
  calleeUid: string;
  calleeOnline?: boolean;
  status: 'ringing' | 'accepted';
  startedAt: number;
}

