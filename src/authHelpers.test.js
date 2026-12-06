import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROLE_CODES,
  canRolePerformAction,
  formatAuthError,
  getAppRedirectUrl,
  loadUserMemberships,
  parseAuthCallback
} from './authHelpers.js';

test('parseAuthCallback handles expired links in hash and query recovery params', () => {
  const expired = parseAuthCallback('', '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  assert.equal(expired.initialMode, 'set-password');
  assert.match(expired.initialAuthError, /expired or invalid/i);

  const queryRecovery = parseAuthCallback('?type=recovery&code=abc123', '');
  assert.equal(queryRecovery.initialMode, 'set-password');
  assert.equal(queryRecovery.initialAuthError, '');
  assert.equal(queryRecovery.hasCallbackToken, true);

  const normal = parseAuthCallback('', '');
  assert.equal(normal.initialMode, 'sign-in');
  assert.equal(normal.initialAuthError, '');
});

test('formatAuthError distinguishes unverified email, wrong password, expired links, and network errors', () => {
  const unverified = formatAuthError({ code: 'email_not_confirmed', message: 'Email not confirmed' }, 'sign-in');
  assert.equal(unverified.needsEmailVerification, true);
  assert.match(unverified.message, /not verified/i);

  const badPass = formatAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' }, 'sign-in');
  assert.equal(badPass.needsEmailVerification, false);
  assert.match(badPass.message, /Incorrect email or password/i);

  const netErr = formatAuthError(new TypeError('Failed to fetch'), 'sign-in');
  assert.match(netErr.message, /Could not reach the authentication service/i);

  const expired = formatAuthError({ code: 'otp_expired', message: 'Token has expired' }, 'set-password');
  assert.match(expired.message, /expired/i);
});

test('getAppRedirectUrl targets the active origin', () => {
  assert.equal(getAppRedirectUrl('http://127.0.0.1:5173', '/'), 'http://127.0.0.1:5173/');
  assert.equal(getAppRedirectUrl('https://clause-finder.vercel.app/', '/'), 'https://clause-finder.vercel.app/');
});

test('loadUserMemberships loads role even if organization name lookup fails', async () => {
  const mockClient = {
    from(table) {
      if (table === 'organization_memberships') {
        return {
          select() { return this; },
          async eq() {
            return { data: [{ organization_id: 'org-1', role: 'paralegal' }], error: null };
          }
        };
      }
      return {
        select() { return this; },
        async in() {
          throw new Error('organizations table blocked');
        }
      };
    }
  };

  const res = await loadUserMemberships(mockClient, 'user-1');
  assert.equal(res.error, '');
  assert.equal(res.memberships.length, 1);
  assert.equal(res.memberships[0].role, 'paralegal');
  assert.equal(res.memberships[0].organizations.name, 'Organization');
});

test('loadUserMemberships reports membership query errors and handles empty rows', async () => {
  const failingClient = {
    from() {
      return {
        select() { return this; },
        async eq() {
          return { data: null, error: { message: 'permission denied for table organization_memberships' } };
        }
      };
    }
  };
  const failed = await loadUserMemberships(failingClient, 'user-1');
  assert.equal(failed.memberships.length, 0);
  assert.match(failed.error, /permission denied/i);

  const emptyClient = {
    from() {
      return {
        select() { return this; },
        async eq() {
          return { data: [], error: null };
        }
      };
    }
  };
  const empty = await loadUserMemberships(emptyClient, 'user-1');
  assert.equal(empty.error, '');
  assert.equal(empty.memberships.length, 0);

  const invalidRoleClient = {
    from() {
      return {
        select() { return this; },
        async eq() {
          return { data: [{ organization_id: 'org-1', role: 'unknown_role' }], error: null };
        }
      };
    }
  };
  const invalidRole = await loadUserMemberships(invalidRoleClient, 'user-1');
  assert.equal(invalidRole.memberships.length, 0);
  assert.match(invalidRole.error, /unrecognized role/i);
});

test('canRolePerformAction enforces all 4 role boundaries', () => {
  assert.equal(canRolePerformAction(ROLE_CODES.Paralegal, 'Flagged for lawyer review'), true);
  assert.equal(canRolePerformAction(ROLE_CODES.Paralegal, 'Decision recorded by in-house counsel'), false);

  assert.equal(canRolePerformAction(ROLE_CODES['Contract manager'], 'Assigned to contracts counsel'), true);
  assert.equal(canRolePerformAction(ROLE_CODES['Contract manager'], 'Decision recorded by in-house counsel'), false);

  assert.equal(canRolePerformAction(ROLE_CODES['Contracts counsel'], 'Wording reviewed'), true);
  assert.equal(canRolePerformAction(ROLE_CODES['Contracts counsel'], 'Escalated to in-house counsel'), true);
  assert.equal(canRolePerformAction(ROLE_CODES['Contracts counsel'], 'Decision recorded by in-house counsel'), false);

  assert.equal(canRolePerformAction(ROLE_CODES['In-house counsel'], 'Decision recorded by in-house counsel'), true);
  assert.equal(canRolePerformAction(ROLE_CODES['In-house counsel'], 'Returned for changes'), true);
});
