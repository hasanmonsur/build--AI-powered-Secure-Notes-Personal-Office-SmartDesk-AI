# Security Specification — SmartDesk AI

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections belongs strictly to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. `ownerId` (or `uid` on `/users/{userId}`) must equal `request.auth.uid` on create and remain immutable on update.
3. `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on both create and update.
4. All document IDs (`userId`, `noteId`, `taskId`, `meetingId`, `messageId`, `entryId`, `connectorId`, `summaryId`, `docId`) must match `^[a-zA-Z0-9_-]+$` and `size() <= 128`.
5. Terminal state locking: `ExecutiveMeeting` records in `completed` or `cancelled` state cannot be mutated; `ScheduledMessage` records in `sent` or `cancelled` state cannot be mutated; `ExecutiveTask` records in `archived` state cannot be mutated.
6. Strict key allowlisting (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update) blocks shadow fields and privilege injection.
7. PII isolation: User email is isolated in `/users/{userId}/private/account` and strictly readable only by the verified owner.
8. `allow list` queries strictly evaluate `resource.data.ownerId == request.auth.uid` in addition to `isOwner(userId)`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-User Note Write**: User B attempts `create` at `/users/userA/notes/n1` with `ownerId: "userA"`. -> `PERMISSION_DENIED`
2. **Owner Spoofing**: User A attempts `create` at `/users/userA/tasks/t1` with `ownerId: "userB"`. -> `PERMISSION_DENIED`
3. **Unverified Email Bypass**: User A with `email_verified: false` attempts `create` at `/users/userA/notes/n1`. -> `PERMISSION_DENIED`
4. **Shadow Field Injection**: User A attempts `create` on `notes` with an extra field `isAdmin: true`. -> `PERMISSION_DENIED`
5. **Shadow Update Injection**: User A attempts `update` on `tasks` adding `secretRole: "owner"`. -> `PERMISSION_DENIED`
6. **Timestamp Forgery**: User A attempts `create` on `notes` with `createdAt` set to a past client timestamp instead of `request.time`. -> `PERMISSION_DENIED`
7. **Immutable Timestamp Tampering**: User A attempts `update` on `notes` changing `createdAt`. -> `PERMISSION_DENIED`
8. **Terminal State Mutation (Sent Message)**: User A attempts `update` on a `ScheduledMessage` whose `status` is already `'sent'`. -> `PERMISSION_DENIED`
9. **Terminal State Mutation (Completed Meeting)**: User A attempts `update` on an `ExecutiveMeeting` whose `status` is `'completed'`. -> `PERMISSION_DENIED`
10. **ID Poisoning**: User A attempts `create` at `/users/userA/notes/../../evil` or a 200-char ID. -> `PERMISSION_DENIED`
11. **Denial of Wallet Oversized String**: User A attempts `create` on `knowledge` with `content` > 30000 chars. -> `PERMISSION_DENIED`
12. **Blanket List Scraping**: User B attempts `list` on `/users/userA/notes` or `/users/userA/private`. -> `PERMISSION_DENIED`
