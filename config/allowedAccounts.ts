/**
 * CODE-LEVEL COORDINATOR ALLOWLIST
 * --------------------------------
 * Only Google accounts listed below are allowed to access this website.
 * The server verifies the Google ID token and checks the signed-in email
 * against this list on every login and session check.
 *
 * Edit this array directly in the code to authorize or revoke accounts.
 */
export const ALLOWED_GOOGLE_ACCOUNTS: readonly string[] = [
  'scientistkrishna2008@gmail.com',
  'coordinator@school.edu',
  'admin@school.edu',
];

export function isAllowedGoogleAccount(email: string | undefined | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return ALLOWED_GOOGLE_ACCOUNTS.some((allowed) => allowed.trim().toLowerCase() === normalized);
}
