// Pure authentication, redirect, membership lookup, and role-permission helpers.

export const ROLE_CODES = {
  Paralegal: 'paralegal',
  'Contract manager': 'contract_manager',
  'Contracts counsel': 'contracts_counsel',
  'In-house counsel': 'in_house_counsel'
};

export const ROLE_NAMES = Object.fromEntries(
  Object.entries(ROLE_CODES).map(([name, code]) => [code, name])
);

export const ROLE_ALLOWED_ACTIONS = {
  paralegal: ['create_review', 'upload_original', 'Flagged for lawyer review'],
  contract_manager: ['create_review', 'upload_original', 'Assigned to reviewer', 'Assigned to contracts counsel'],
  contracts_counsel: ['Escalated to in-house counsel', 'Wording reviewed'],
  in_house_counsel: ['Decision recorded by in-house counsel', 'Returned for changes', 'Needs more review']
};

export function canRolePerformAction(roleCode, action) {
  return Boolean(ROLE_ALLOWED_ACTIONS[roleCode]?.includes(action));
}

export function getAppRedirectUrl(origin, pathname = '/') {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const cleanPath = pathname && pathname !== '/' ? pathname : '/';
  return `${cleanOrigin}${cleanPath}`;
}

export function parseAuthCallback(search = '', hash = '') {
  const queryParams = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  const hashParams = new URLSearchParams(String(hash || '').replace(/^#/, ''));

  const getParam = (key) => hashParams.get(key) || queryParams.get(key) || '';

  const errorCode = getParam('error_code');
  const error = getParam('error');
  const errorDescription = getParam('error_description');
  const type = getParam('type');
  const hasCode = Boolean(queryParams.get('code'));
  const hasAccessToken = Boolean(hashParams.get('access_token'));

  const isExpiredOrDenied =
    errorCode === 'otp_expired' ||
    errorCode === 'access_denied' ||
    /expired|invalid/i.test(errorDescription);

  const isPasswordFlow = type === 'recovery' || type === 'invite';

  let initialAuthError = '';
  if (isExpiredOrDenied) {
    initialAuthError =
      'That email link is expired or invalid. Enter your email below and request a fresh link.';
  } else if (error || errorDescription) {
    initialAuthError = errorDescription || 'The email link could not be verified. Request a fresh link below.';
  }

  return {
    initialMode: isPasswordFlow || (isExpiredOrDenied && !hasAccessToken) ? 'set-password' : 'sign-in',
    initialAuthError,
    isPasswordFlow,
    isEmailVerification: type === 'signup' || type === 'email_change',
    hasCallbackToken: hasCode || hasAccessToken
  };
}

export function formatAuthError(err, context = 'sign-in') {
  const raw = String(err?.message || err || '');
  const code = String(err?.code || '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed')
  ) {
    return {
      message: 'Could not reach the authentication service. Check your internet connection and Supabase URL, then try again.',
      needsEmailVerification: false
    };
  }

  if (code === 'email_not_confirmed' || lower.includes('email not confirmed')) {
    return {
      message: 'Your email address is not verified yet. Open the verification link in your email or resend it below.',
      needsEmailVerification: true
    };
  }

  if (code === 'invalid_credentials' || lower.includes('invalid login credentials')) {
    return {
      message: 'Incorrect email or password. Check your details or use “Forgot password?” to reset it.',
      needsEmailVerification: false
    };
  }

  if (code === 'otp_expired' || lower.includes('expired') || lower.includes('invalid token')) {
    return {
      message: 'That email link has expired or was already used. Request a fresh link below.',
      needsEmailVerification: false
    };
  }

  if (code === 'over_email_send_rate_limit' || err?.status === 429 || lower.includes('rate limit')) {
    return {
      message: 'Too many email requests. Wait a minute before requesting another link.',
      needsEmailVerification: false
    };
  }

  if (context === 'set-password') {
    return {
      message: raw || 'Could not save your password. Use at least 8 characters and reopen the latest email link if it expired.',
      needsEmailVerification: false
    };
  }

  if (context === 'sign-up') {
    return {
      message: raw || 'Could not create your account. Check your email and password (at least 8 characters) and try again.',
      needsEmailVerification: false
    };
  }

  if (context === 'reset') {
    return {
      message: raw || 'Could not send a password reset link. Check the email address and Supabase email settings.',
      needsEmailVerification: false
    };
  }

  return {
    message: raw || 'Sign-in failed. Check your email and password, or use “Forgot password?” to set a new one.',
    needsEmailVerification: false
  };
}

export async function loadUserMemberships(client, userId) {
  if (!client || !userId) {
    return { memberships: [], error: '' };
  }

  try {
    const { data, error } = await client
      .from('organization_memberships')
      .select('organization_id,role')
      .eq('user_id', userId);

    if (error) {
      return {
        memberships: [],
        error: `Could not load your organization membership (${error.message || 'database query failed'}). Check Supabase policies and try again.`
      };
    }

    const rows = data || [];
    if (!rows.length) {
      return { memberships: [], error: '' };
    }

    // Resilient organization name lookup: never block valid memberships if org name lookup fails
    let nameById = {};
    try {
      const orgIds = [...new Set(rows.map((row) => row.organization_id).filter(Boolean))];
      if (orgIds.length) {
        const { data: orgs } = await client
          .from('organizations')
          .select('id,name')
          .in('id', orgIds);
        nameById = Object.fromEntries((orgs || []).map((org) => [org.id, org.name]));
      }
    } catch {
      nameById = {};
    }

    const memberships = rows
      .map((row) => {
        const normalizedRole = String(row.role || '').trim().toLowerCase();
        if (!ROLE_NAMES[normalizedRole]) return null;
        return {
          ...row,
          role: normalizedRole,
          organizations: { name: nameById[row.organization_id] || 'Organization' }
        };
      })
      .filter(Boolean);

    if (rows.length > 0 && memberships.length === 0) {
      return {
        memberships: [],
        error: 'An unrecognized role value was found in organization_memberships. Ask your administrator to set a valid role (paralegal, contract_manager, contracts_counsel, or in_house_counsel).'
      };
    }

    return { memberships, error: '' };
  } catch (err) {
    return {
      memberships: [],
      error: `Could not reach the organization membership service (${err?.message || 'network error'}).`
    };
  }
}
