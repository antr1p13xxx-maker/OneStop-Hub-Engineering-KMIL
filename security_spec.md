# Security Specification — OneStop Hub Engineering (Firestore)

## 1. Data Invariants
1. **Identity & Verification Gate**: Every read and write operation requires an authenticated Google user (`request.auth.uid != null`) whose email is verified (`request.auth.token.email_verified == true`).
2. **Master Gate Membership Binding**: Subcollections under `/workspaces/{workspaceId}` (`groups`, `shortcuts`, `settings`, `presence`) enforce active membership via `exists(/databases/$(database)/documents/workspaces/$(workspaceId)/members/$(request.auth.uid))` (with `existsAfter()` for atomic batch creation). Removing a member from `/members/{uid}` synchronously revokes all workspace access.
3. **Anti-Privilege-Escalation on Membership**: When joining a `shared` workspace, a user can ONLY create `/workspaces/{workspaceId}/members/{request.auth.uid}` with `role == 'member'` (cannot self-assign `'owner'` or `'editor'`). Joining a `private` workspace is rejected unless the user is the workspace owner. Only the workspace owner or bootstrapped admin can modify another member's `role` or delete another member.
4. **Referential Integrity for Shortcuts**: Creating or reassigning a `ShortcutItem` MUST verify that `groupId` exists inside `/workspaces/{workspaceId}/groups/{groupId}` (via `exists()` or `existsAfter()`).
5. **Immutable Ownership & Timestamps**: `ownerId`, `uid`, `id`, `joinedAt`, and `createdAt` cannot be modified after creation. All `createdAt`, `joinedAt`, and `updatedAt` timestamps MUST equal `request.time`.
6. **PII Isolation**: User email is strictly isolated inside `/users/{userId}/private/profile`, readable/writable only by `userId == request.auth.uid` or verified bootstrapped admin (`An.Tr1p13xxx@gmail.com` with `email_verified == true`). Shared `members` and `presence` subcollections contain NO PII (`email`, `phone`, `address`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Email Spoof**: `{ auth: { uid: 'attacker', token: { email: 'An.Tr1p13xxx@gmail.com', email_verified: false } } }` reading `/users/victim/private/profile`. -> **DENIED**
2. **Cross-Tenant Ownership Hijack**: User A creates `/workspaces/ws_b` with `ownerId: 'user_b'`. -> **DENIED**
3. **Self-Assigned Owner Escalation on Shared Workspace**: User B joins `/workspaces/onestop-hub-shared/members/user_b` with `role: 'owner'`. -> **DENIED**
4. **Unauthorized Private Workspace Join**: Attacker tries to join `/workspaces/user_a/members/attacker` where `visibility == 'private'`. -> **DENIED**
5. **Shadow Ghost Field Injection (Create)**: Create `ShortcutItem` with valid fields plus `{ isAdmin: true }`. -> **DENIED**
6. **Shadow Ghost Field Injection (Update)**: Update `ShortcutItem` `title` while sneaking `{ ownerId: 'attacker' }` or `{ ghostFlag: 1 }`. -> **DENIED**
7. **Client Timestamp Forgery**: Create `ShortcutGroup` with `createdAt: Timestamp(2020-01-01)` instead of server `request.time`. -> **DENIED**
8. **Orphan Shortcut (Invalid `groupId`)**: Create `ShortcutItem` referencing `groupId: 'non_existent_group'`. -> **DENIED**
9. **ID Poisoning Attack**: Target path `/workspaces/ws_1/shortcuts/invalid$id!with*bad#chars` or 1.5KB ID string. -> **DENIED**
10. **Denial-of-Wallet String Overflow**: Create `ShortcutItem` with 5,000-char `url` or 1MB `customLogoSrc`. -> **DENIED**
11. **Non-Member List Scraping**: Non-member User C runs `list` query on `/workspaces/ws_private/shortcuts`. -> **DENIED**
12. **PII Cross-User Read**: User A runs `get` on `/users/user_b/private/profile` or `/users/user_b/private/preferences`. -> **DENIED**
