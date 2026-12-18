/**
 * CODE-LEVEL COORDINATOR ACCOUNTS
 * -------------------------------
 * Only accounts listed below (matching ID and password) are allowed to sign in
 * and access the School Timetable Coordinator website.
 *
 * Edit this array directly in the code to add, update, or remove accounts.
 */
export interface CoordinatorAccount {
  id: string;
  password: string;
  name: string;
}

export const ALLOWED_ACCOUNTS: readonly CoordinatorAccount[] = [
  {
    id: 'sai',
    password: '123sai',
    name: 'Sai',
  },
  {
    id: 'coordinator',
    password: 'school@2026',
    name: 'School Coordinator',
  },
  {
    id: 'admin',
    password: 'admin@2026',
    name: 'School Admin',
  },
];

export function findAllowedAccountById(id: string | undefined | null): CoordinatorAccount | null {
  if (!id) return null;
  const normalized = id.trim().toLowerCase();
  return (
    ALLOWED_ACCOUNTS.find((acc) => acc.id.trim().toLowerCase() === normalized) ?? null
  );
}

export function verifyCoordinatorCredentials(
  id: string | undefined | null,
  password: string | undefined | null
): CoordinatorAccount | null {
  if (!id || !password) return null;
  const account = findAllowedAccountById(id);
  if (!account) return null;
  return account.password === password ? account : null;
}
