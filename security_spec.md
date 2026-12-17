# MC Voice Security Specification (Phase 0: Payload-First TDD)

## 1. Data Invariants
1. **PII Isolation**: Email addresses and personal preferences live exclusively in `/users/{userId}`, readable and writable only by `request.auth.uid == userId`. Public member listings use `/profiles/{userId}`, which contains zero PII.
2. **Identity Integrity**: Every write must verify `request.auth != null && request.auth.token.email_verified == true`. Any `uid` or `authorId` or `ownerId` field on creation must equal `request.auth.uid`.
3. **Username Uniqueness**: `/usernames/{username}` enforces lowercase alphanumeric + underscore (`^[a-z0-9_]+$`, 3–24 chars) and cannot be overwritten by another user.
4. **Master Gate for Subcollections**: Channels and messages under `/rooms/{roomId}` check the parent `/rooms/{roomId}` document (`exists` / `get`) and require the room to be public or owned by the requester. Channel creation is restricted to the room owner.
5. **Immutable Audit & Ownership Fields**: `uid`, `ownerId`, `authorId`, `roomId`, `channelId`, and `createdAt` cannot be modified after creation. All `createdAt` / `updatedAt` timestamps must equal `request.time`.
6. **Strict Bounds & Anti-Shadow-Fields**: Every string enforces `.size()` limits, every ID matches `^[a-zA-Z0-9_\-]+$`, and every `create`/`update` enforces `hasOnly(...)` on keys and `affectedKeys()`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **PII Leak Read**: Non-owner authenticated user calls `get(/users/victimUid)` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile**: Owner creates `/profiles/uid` with extra `isAdmin: true` -> `PERMISSION_DENIED`.
3. **Unverified Email Spoof**: User with `email_verified: false` tries to create `/profiles/uid` -> `PERMISSION_DENIED`.
4. **UID Spoofing on Profile**: Attacker tries to create `/profiles/victimUid` with `uid: request.auth.uid` -> `PERMISSION_DENIED`.
5. **Username Hijack**: Attacker tries to update or delete `/usernames/takenname` owned by another UID -> `PERMISSION_DENIED`.
6. **Blanket List Query on Profiles**: Client tries `list(/profiles)` without `where('isPublic', '==', true)` -> `PERMISSION_DENIED`.
7. **Room Ownership Hijack**: Non-owner tries to update `/rooms/room1` name or `ownerId` -> `PERMISSION_DENIED`.
8. **Orphan Channel Creation**: User tries to create `/rooms/nonexistent/channels/ch1` -> `PERMISSION_DENIED`.
9. **Unauthorized Channel Creation**: Non-owner tries to add a channel to someone else's room -> `PERMISSION_DENIED`.
10. **Message Impersonation**: Attacker sends message in `/rooms/r1/channels/c1/messages/m1` with `authorId: 'victim'` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: User submits `createdAt` in the past instead of `request.time` -> `PERMISSION_DENIED`.
12. **Resource Exhaustion / ID Poisoning**: User submits a 2,000-character message or invalid ID `../admin` -> `PERMISSION_DENIED`.
