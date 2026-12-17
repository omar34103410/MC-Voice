import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

interface UserSummary {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string;
}

interface VoiceParticipant extends UserSummary {
  roomId: string;
  channelId: string;
  muted: boolean;
  deafened: boolean;
  videoEnabled: boolean;
  speaking: boolean;
  joinedAt: number;
}

interface ConnectedClient {
  socket: WebSocket;
  clientId: string;
  user: UserSummary | null;
  voiceChannelKey: string | null;
}

interface ActiveCall {
  dmId: string;
  caller: UserSummary;
  calleeUid: string;
  status: 'ringing' | 'accepted';
  startedAt: number;
  timeoutId?: ReturnType<typeof setTimeout>;
}

const clients = new Map<string, ConnectedClient>();
// channelKey -> Map<uid, VoiceParticipant>
const voiceChannels = new Map<string, Map<string, VoiceParticipant>>();
// dmId -> ActiveCall
const activeCalls = new Map<string, ActiveCall>();

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendToUser(uid: string, payload: unknown, excludeClientId?: string): number {
  let delivered = 0;
  for (const target of clients.values()) {
    if (
      target.user?.uid === uid &&
      target.clientId !== excludeClientId &&
      target.socket.readyState === WebSocket.OPEN
    ) {
      sendJson(target.socket, payload);
      delivered++;
    }
  }
  return delivered;
}

function hasOnlineUser(uid: string): boolean {
  for (const c of clients.values()) {
    if (c.user?.uid === uid && c.socket.readyState === WebSocket.OPEN) {
      return true;
    }
  }
  return false;
}

function serializeCall(call: ActiveCall) {
  return {
    dmId: call.dmId,
    caller: call.caller,
    calleeUid: call.calleeUid,
    calleeOnline: hasOnlineUser(call.calleeUid),
    status: call.status,
    startedAt: call.startedAt,
  };
}

function clearCall(dmId: string) {
  const existing = activeCalls.get(dmId);
  if (existing?.timeoutId) {
    clearTimeout(existing.timeoutId);
  }
  activeCalls.delete(dmId);
  return existing;
}

function broadcastAll(payload: unknown) {
  const serialized = JSON.stringify(payload);
  for (const client of clients.values()) {
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(serialized);
    }
  }
}

function getSerializedVoiceState(): Record<string, VoiceParticipant[]> {
  const result: Record<string, VoiceParticipant[]> = {};
  for (const [key, map] of voiceChannels.entries()) {
    if (map.size > 0) {
      result[key] = Array.from(map.values());
    }
  }
  return result;
}

function getOnlineUsers(): UserSummary[] {
  const seen = new Map<string, UserSummary>();
  for (const c of clients.values()) {
    if (c.user && !seen.has(c.user.uid)) {
      seen.set(c.user.uid, c.user);
    }
  }
  return Array.from(seen.values());
}

function removeClientFromVoice(client: ConnectedClient) {
  if (!client.voiceChannelKey || !client.user) return;
  const key = client.voiceChannelKey;
  const uid = client.user.uid;
  const channelMap = voiceChannels.get(key);
  if (channelMap) {
    channelMap.delete(uid);
    if (channelMap.size === 0) {
      voiceChannels.delete(key);
    }
  }
  client.voiceChannelKey = null;

  broadcastAll({
    type: 'voice:user-left',
    channelKey: key,
    uid,
  });
  broadcastAll({
    type: 'voice:state',
    channels: getSerializedVoiceState(),
  });

  // Cancel any pending ringing DM call if the caller left voice
  if (key.startsWith('dm:')) {
    const dmId = key.slice(3);
    const pending = activeCalls.get(dmId);
    if (pending && pending.caller.uid === uid && pending.status === 'ringing') {
      clearCall(dmId);
      const endPayload = { type: 'call:ended', dmId, reason: 'cancelled', byUid: uid };
      sendToUser(pending.caller.uid, endPayload);
      sendToUser(pending.calleeUid, endPayload);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, onlineCount: getOnlineUsers().length });
  });

  // Safe avatar upload endpoint storing small WebP/JPEG/PNG files on disk so Firestore only stores a short URL
  app.post('/api/upload-avatar', (req, res) => {
    try {
      const { uid, dataUrl } = req.body as { uid?: string; dataUrl?: string };
      if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
        res.status(400).json({ error: 'Invalid user identifier' });
        return;
      }
      if (!dataUrl || typeof dataUrl !== 'string') {
        res.status(400).json({ error: 'Missing image payload' });
        return;
      }
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'Unsupported image format' });
        return;
      }
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.byteLength > 250 * 1024) {
        res.status(400).json({ error: 'Avatar exceeds 250KB size limit' });
        return;
      }
      const filename = `avatar_${uid.slice(0, 16)}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
      res.json({ url: `/uploads/${filename}` });
    } catch (err) {
      console.error('Avatar upload failed:', err);
      res.status(500).json({ error: 'Failed to store avatar' });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket) => {
    const clientId = crypto.randomUUID();
    const client: ConnectedClient = {
      socket,
      clientId,
      user: null,
      voiceChannelKey: null,
    };
    clients.set(clientId, client);

    sendJson(socket, {
      type: 'init',
      clientId,
      onlineUsers: getOnlineUsers(),
      channels: getSerializedVoiceState(),
    });

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (!msg || typeof msg.type !== 'string') return;

        switch (msg.type) {
          case 'client:hello': {
            const u = msg.user;
            if (!u || typeof u.uid !== 'string' || typeof u.displayName !== 'string') return;
            client.user = {
              uid: String(u.uid).slice(0, 128),
              displayName: String(u.displayName).slice(0, 40),
              username: String(u.username || 'user').slice(0, 24),
              avatarUrl: String(u.avatarUrl || '').slice(0, 512),
            };
            // Update participant metadata if already in voice
            if (client.voiceChannelKey) {
              const p = voiceChannels.get(client.voiceChannelKey)?.get(client.user.uid);
              if (p) {
                p.displayName = client.user.displayName;
                p.username = client.user.username;
                p.avatarUrl = client.user.avatarUrl;
              }
            }
            broadcastAll({ type: 'presence:list', onlineUsers: getOnlineUsers() });
            broadcastAll({ type: 'voice:state', channels: getSerializedVoiceState() });

            // Deliver any active incoming call waiting for this user
            for (const call of activeCalls.values()) {
              if (call.calleeUid === client.user.uid && call.status === 'ringing') {
                sendJson(socket, { type: 'call:incoming', call: serializeCall(call) });
                sendToUser(call.caller.uid, { type: 'call:outgoing', call: serializeCall(call) });
              }
            }
            break;
          }

          case 'call:ring': {
            if (!client.user) return;
            const dmId = String(msg.dmId || '').slice(0, 260);
            const toUid = String(msg.toUid || '').slice(0, 128);
            if (!dmId || !toUid || toUid === client.user.uid) return;

            clearCall(dmId);
            const timeoutId = setTimeout(() => {
              const current = activeCalls.get(dmId);
              if (current && current.status === 'ringing') {
                clearCall(dmId);
                const endPayload = {
                  type: 'call:ended',
                  dmId,
                  reason: 'missed',
                  byUid: current.calleeUid,
                };
                sendToUser(current.caller.uid, endPayload);
                sendToUser(current.calleeUid, endPayload);
              }
            }, 45000);

            const call: ActiveCall = {
              dmId,
              caller: client.user,
              calleeUid: toUid,
              status: 'ringing',
              startedAt: Date.now(),
              timeoutId,
            };
            activeCalls.set(dmId, call);

            const payloadCall = serializeCall(call);
            sendToUser(client.user.uid, { type: 'call:outgoing', call: payloadCall });
            sendToUser(toUid, { type: 'call:incoming', call: payloadCall });
            break;
          }

          case 'call:accept': {
            if (!client.user) return;
            const dmId = String(msg.dmId || '').slice(0, 260);
            const call = activeCalls.get(dmId);
            if (!call || call.calleeUid !== client.user.uid) return;
            if (call.timeoutId) clearTimeout(call.timeoutId);
            call.status = 'accepted';
            activeCalls.delete(dmId);

            const acceptedPayload = {
              type: 'call:accepted',
              dmId,
              byUser: client.user,
            };
            sendToUser(call.caller.uid, acceptedPayload);
            sendToUser(call.calleeUid, acceptedPayload);
            break;
          }

          case 'call:decline': {
            if (!client.user) return;
            const dmId = String(msg.dmId || '').slice(0, 260);
            const call = activeCalls.get(dmId);
            if (!call || call.calleeUid !== client.user.uid) return;
            clearCall(dmId);

            const endPayload = {
              type: 'call:ended',
              dmId,
              reason: 'declined',
              byUid: client.user.uid,
            };
            sendToUser(call.caller.uid, endPayload);
            sendToUser(call.calleeUid, endPayload);
            break;
          }

          case 'call:cancel': {
            if (!client.user) return;
            const dmId = String(msg.dmId || '').slice(0, 260);
            const call = activeCalls.get(dmId);
            if (!call || call.caller.uid !== client.user.uid) return;
            clearCall(dmId);

            const endPayload = {
              type: 'call:ended',
              dmId,
              reason: 'cancelled',
              byUid: client.user.uid,
            };
            sendToUser(call.caller.uid, endPayload);
            sendToUser(call.calleeUid, endPayload);
            break;
          }

          case 'dm:typing': {
            if (!client.user || !msg.dmId || !msg.toUid) return;
            const dmId = String(msg.dmId).slice(0, 260);
            const toUid = String(msg.toUid).slice(0, 128);
            sendToUser(toUid, {
              type: 'dm:typing',
              dmId,
              fromUid: client.user.uid,
              isTyping: Boolean(msg.isTyping),
            });
            break;
          }

          case 'voice:join': {
            if (!client.user) return;
            const roomId = String(msg.roomId || '').slice(0, 64);
            const channelId = String(msg.channelId || '').slice(0, 260);
            if (!roomId || !channelId) return;
            const channelKey = `${roomId}:${channelId}`;

            if (client.voiceChannelKey && client.voiceChannelKey !== channelKey) {
              removeClientFromVoice(client);
            }

            if (!voiceChannels.has(channelKey)) {
              voiceChannels.set(channelKey, new Map());
            }
            const channelMap = voiceChannels.get(channelKey)!;
            const participant: VoiceParticipant = {
              ...client.user,
              roomId,
              channelId,
              muted: Boolean(msg.muted),
              deafened: Boolean(msg.deafened),
              videoEnabled: Boolean(msg.videoEnabled),
              speaking: false,
              joinedAt: Date.now(),
            };

            const existingPeers = Array.from(channelMap.values()).filter(
              (p) => p.uid !== client.user!.uid
            );
            channelMap.set(client.user.uid, participant);
            client.voiceChannelKey = channelKey;

            sendJson(socket, {
              type: 'voice:peers',
              channelKey,
              peers: existingPeers,
            });

            broadcastAll({
              type: 'voice:user-joined',
              channelKey,
              participant,
            });
            broadcastAll({
              type: 'voice:state',
              channels: getSerializedVoiceState(),
            });
            break;
          }

          case 'voice:leave': {
            removeClientFromVoice(client);
            break;
          }

          case 'voice:status': {
            if (!client.user || !client.voiceChannelKey) return;
            const channelMap = voiceChannels.get(client.voiceChannelKey);
            const participant = channelMap?.get(client.user.uid);
            if (!participant) return;

            if (typeof msg.muted === 'boolean') participant.muted = msg.muted;
            if (typeof msg.deafened === 'boolean') participant.deafened = msg.deafened;
            if (typeof msg.videoEnabled === 'boolean') participant.videoEnabled = msg.videoEnabled;
            if (typeof msg.speaking === 'boolean') participant.speaking = msg.speaking;

            broadcastAll({
              type: 'voice:participant-updated',
              channelKey: client.voiceChannelKey,
              participant,
            });
            break;
          }

          case 'rtc:offer':
          case 'rtc:answer':
          case 'rtc:ice': {
            if (!client.user || !msg.toUid) return;
            const targetUid = String(msg.toUid);
            sendToUser(
              targetUid,
              {
                type: msg.type,
                fromUid: client.user.uid,
                channelKey: msg.channelKey,
                sdp: msg.sdp,
                candidate: msg.candidate,
              },
              client.clientId
            );
            break;
          }

          default:
            break;
        }
      } catch {
        // Ignore malformed packets
      }
    });

    socket.on('close', () => {
      const uid = client.user?.uid;
      removeClientFromVoice(client);
      clients.delete(clientId);

      // Only cancel pending caller calls if caller has no other open socket
      if (uid && !hasOnlineUser(uid)) {
        for (const [dmId, call] of activeCalls.entries()) {
          if (call.caller.uid === uid && call.status === 'ringing') {
            clearCall(dmId);
            sendToUser(call.calleeUid, {
              type: 'call:ended',
              dmId,
              reason: 'cancelled',
              byUid: uid,
            });
          }
        }
      }

      broadcastAll({ type: 'presence:list', onlineUsers: getOnlineUsers() });
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MC Voice server listening on port ${PORT}`);
  });
}

startServer();
