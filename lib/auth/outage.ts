/**
 * The Supabase auth library RETURNS network and server failures as ordinary errors. These must not be
 * read as "wrong password" or "signed out". Access is still denied in every case.
 */
export function isAuthOutage(error: unknown): boolean {
  if (!error) return false;
  const { name, status } = error as { name?: string; status?: number };
  return name === "AuthRetryableFetchError" || status === 0 || (typeof status === "number" && status >= 500);
}

export const AUTH_UNAVAILABLE = "Sign-in is temporarily unavailable. Please try again in a few minutes.";

export class AuthUnavailableError extends Error {
  name = "AuthUnavailableError";
}
