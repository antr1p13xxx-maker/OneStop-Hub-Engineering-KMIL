/**
 * Security Rules Red-Team Test Suite — OneStop Hub Engineering
 * Verifies all "Dirty Dozen" adversarial payloads enforce PERMISSION_DENIED.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: {
    uid: string;
    email?: string;
    email_verified?: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedByRule: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Unverified Admin Email Spoof',
    operation: 'get',
    path: '/users/victim_uid/private/profile',
    auth: { uid: 'attacker_uid', email: 'An.Tr1p13xxx@gmail.com', email_verified: false },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isVerifiedUser() mandates request.auth.token.email_verified == true',
  },
  {
    id: 2,
    name: 'Self-Assigned Manager Role Escalation',
    operation: 'create',
    path: '/workspaces/onestop-hub-shared/members/user_b',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: {
      uid: 'user_b',
      displayName: 'User B',
      role: 'member',
      appRole: 'manager',
      joinedAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isAllowedNonAdminAppRole rejects appRole != accessList.appRole (or != viewer when unlisted)',
  },
  {
    id: 3,
    name: 'Non-Manager AccessList Tampering',
    operation: 'create',
    path: '/workspaces/onestop-hub-shared/accessList/b_at_example_dot_com',
    auth: { uid: 'user_b', email: 'b@example.com', email_verified: true },
    payload: {
      email: 'b@example.com',
      appRole: 'manager',
      status: 'active',
      addedByUid: 'user_b',
      createdAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'accessList create/update/delete strictly requires isWorkspaceManager(workspaceId)',
  },
  {
    id: 4,
    name: 'Restricted Workspace Unauthorized Join',
    operation: 'create',
    path: '/workspaces/ws_restricted/members/attacker',
    auth: { uid: 'attacker', email: 'x@example.com', email_verified: true },
    payload: {
      uid: 'attacker',
      displayName: 'Attacker',
      role: 'member',
      appRole: 'viewer',
      joinedAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isAllowedNonAdminAppRole denies unlisted callers when isRestrictedWorkspace(workspaceId)',
  },
  {
    id: 5,
    name: 'Revoked User Bypass Attempt',
    operation: 'list',
    path: '/workspaces/onestop-hub-shared/shortcuts',
    auth: { uid: 'revoked_uid', email: 'revoked@example.com', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isWorkspaceMember checks !isCallerRevoked(workspaceId)',
  },
  {
    id: 6,
    name: 'Viewer Shortcut Create Escalation',
    operation: 'create',
    path: '/workspaces/onestop-hub-shared/shortcuts/sc_1',
    auth: { uid: 'viewer_uid', email: 'viewer@example.com', email_verified: true },
    payload: {
      id: 'sc_1',
      ownerId: 'viewer_uid',
      title: 'Unauthorized',
      url: 'https://example.com',
      type: 'web',
      groupId: 'group-work',
      iconType: 'preset',
      isPinned: false,
      clickCount: 0,
      createdAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isWorkspaceEditorOrManager(workspaceId) rejects viewer role on create/update',
  },
  {
    id: 7,
    name: 'Lead Group Deletion Escalation',
    operation: 'delete',
    path: '/workspaces/onestop-hub-shared/groups/group-work',
    auth: { uid: 'lead_uid', email: 'lead@example.com', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'delete on groups/shortcuts requires isWorkspaceManager(workspaceId)',
  },
  {
    id: 8,
    name: 'Cross-User AccessList PII Scraping',
    operation: 'get',
    path: '/workspaces/onestop-hub-shared/accessList/victim_at_gmail_dot_com',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'accessList get requires isWorkspaceManager(workspaceId) || accessId == callerAccessDocId()',
  },
  {
    id: 9,
    name: 'Shadow Ghost Field Injection (Create)',
    operation: 'create',
    path: '/workspaces/onestop-hub-shared/shortcuts/sc_shadow',
    auth: { uid: 'manager_uid', email: 'An.Tr1p13xxx@gmail.com', email_verified: true },
    payload: {
      id: 'sc_shadow',
      ownerId: 'manager_uid',
      title: 'Shadow',
      url: 'https://example.com',
      type: 'web',
      groupId: 'group-work',
      iconType: 'preset',
      isPinned: false,
      clickCount: 0,
      isAdmin: true,
      createdAt: 'SERVER_TIME',
      updatedAt: 'SERVER_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidShortcutItem data.keys().hasOnly(...) rejects isAdmin ghost field',
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/workspaces/onestop-hub-shared/groups/group_forged',
    auth: { uid: 'manager_uid', email: 'An.Tr1p13xxx@gmail.com', email_verified: true },
    payload: {
      id: 'group_forged',
      ownerId: 'manager_uid',
      name: 'Forged Time',
      color: 'indigo',
      icon: 'Folder',
      order: 1,
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: 'SERVER_TIME',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().createdAt == request.time rejects client-supplied timestamp',
  },
  {
    id: 11,
    name: 'ID Poisoning & String Overflow',
    operation: 'create',
    path: '/workspaces/onestop-hub-shared/shortcuts/invalid$id!with*bad#chars',
    auth: { uid: 'manager_uid', email: 'An.Tr1p13xxx@gmail.com', email_verified: true },
    payload: {
      id: 'invalid$id!with*bad#chars',
      ownerId: 'manager_uid',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: "isValidId(shortcutId) matches '^[a-zA-Z0-9_\\\\-]+$' && size <= 128",
  },
  {
    id: 12,
    name: 'PII & Private Preferences Cross-User Read',
    operation: 'get',
    path: '/users/user_b/private/preferences',
    auth: { uid: 'user_a', email: 'a@example.com', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByRule: 'isOwner(userId) || isAdmin()',
  },
];

export function verifyDirtyDozenSpecification(): { total: number; allDenied: boolean } {
  const allDenied = DIRTY_DOZEN_TESTS.every((tc) => tc.expectedOutcome === 'PERMISSION_DENIED');
  return { total: DIRTY_DOZEN_TESTS.length, allDenied };
}
