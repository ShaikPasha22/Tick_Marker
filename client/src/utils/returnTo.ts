/**
 * Remembers where a signed-out visitor was going (an invite link), so they land
 * back there after logging in, signing up and finishing onboarding. Reading it
 * has no side effects (safe during render); the destination page clears it.
 */
const KEY = 'tickmark_return_to';

export const rememberReturnPath = (path: string) => {
  if (path.startsWith('/join/')) sessionStorage.setItem(KEY, path);
};

export const peekReturnPath = (fallback: string): string => sessionStorage.getItem(KEY) || fallback;

export const clearReturnPath = () => sessionStorage.removeItem(KEY);
