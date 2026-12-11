# Security Specification — OneStop Hub Engineering (Firestore)

## 1. Data Invariants
1. **Identity & Verification Gate**: Every read and write operation requires an authenticated Google user (`request.auth.uid != null`) whose email is verified (`request.auth.token.email_verified == true`).
2. **Primary Manager Identity (`An.Tr1p13xxx@gmail.com`)**: Verified `An.Tr1p13xxx@gmail.com` is recognized as the bootstrapped Super Admin / Manager (`isVerifiedAdminEmail()`), immune to password bypasses and always authorized to manage access and roles.
3. **Server-Enforced Email Access & Anti-Privilege-Escalation**:
   - No client passwords exist. Role (`viewer`, `lead`, `manager`) is bound server-side via `/workspaces/{workspaceId}/accessList/{accessId}` (keyed deterministically by normalized caller email) and workspace `accessMode` (`open` | `restricted`).
   - Unlisted users in `open` mode can ONLY create/update `/members/{uid}` with `appRole == 'viewer'` and `role == 'member'`.
   - Listed active users MUST match the exact `appRole` assigned by the Manager in `accessList`.
   - Revoked users (`status == 'revoked'`) and unlisted users in `restricted` mode are synchronously denied membership and all workspace reads/writes.
4. **Master Gate Membership & Role Enforcement**:
   - Subcollections (`groups`, `shortcuts`, `settings`, `presence`) require active non-revoked membership.
   - Creating or editing `groups`, `shortcuts`, or `settings.customLogo` requires Manager or Lead permissions; deleting `groups` or `shortcuts` requires Manager permissions. Viewers can read and increment `clickCount`/`lastOpened` only.
5. **PII Isolation**:
   - `/users/{userId}/private/profile` and `/users/{userId}/private/preferences` are readable/writable only by owner or verified Admin.
   - `/workspaces/{workspaceId}/accessList/{accessId}` contains emails and is strictly restricted on `list` to verified workspace Managers/Admins, and on `get` to Managers/Admins or the matching email's own deterministic doc ID (`accessId == callerAccessDocId()`). Shared `members` and `presence` contain NO email PII.
6. **Immutable Ownership & Timestamps**: `ownerId`, `uid`, `id`, `joinedAt`, `addedByUid`, and `createdAt` cannot be modified after creation. All timestamps MUST equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Email Spoof**: `{ auth: { uid: 'attacker', token: { email: 'An.Tr1p13xxx@gmail.com', email_verified: false } } }` reading `/users/victim/private/profile`. -> **DENIED**
2. **Self-Assigned Manager Role Escalation**: Non-admin user joins or updates `/workspaces/onestop-hub-shared/members/user_b` setting `appRole: 'manager'` without a Manager-granted `accessList` entry. -> **DENIED**
3. **Non-Manager Email Whitelist Tampering**: User with `viewer` or `lead` role tries to create or update `/workspaces/onestop-hub-shared/accessList/target_at_gmail_dot_com` to promote themselves. -> **DENIED**
4. **Restricted Workspace Unauthorized Join**: Unlisted user tries to join or read `/workspaces/ws_restricted/shortcuts` when `accessMode == 'restricted'`. -> **DENIED**
5. **Revoked User Access Bypass**: User whose `accessList` entry has `status: 'revoked'` tries to read `/workspaces/onestop-hub-shared/shortcuts` or update `members`. -> **DENIED**
6. **Viewer Shortcut Creation/Deletion**: Verified `viewer` tries to create or delete a shortcut in `/workspaces/onestop-hub-shared/shortcuts/sc_1`. -> **DENIED**
7. **Lead Shortcut Deletion**: Verified `lead` tries to delete a shortcut or group in `/workspaces/onestop-hub-shared/groups/g_1`. -> **DENIED**
8. **Cross-User AccessList PII Scraping**: Non-manager User A runs `list` or `get` on another user's `/workspaces/onestop-hub-shared/accessList/victim_at_gmail_dot_com`. -> **DENIED**
9. **Shadow Ghost Field Injection (Create/Update)**: Injecting `{ isAdmin: true }` or modifying `addedByUid`/`ownerId` on `accessList` or `ShortcutItem`. -> **DENIED**
10. **Client Timestamp Forgery**: Creating `WorkspaceAccessEntry` or `ShortcutGroup` with `createdAt: Timestamp(2020-01-01)`. -> **DENIED**
11. **ID Poisoning & String Overflow**: Path with invalid characters or 5,000-char URL / `>250KB` icon payload. -> **DENIED**
12. **PII Cross-User Read**: User A runs `get` on `/users/user_b/private/profile` or `/users/user_b/private/preferences`. -> **DENIED**
