/** Ключ сессии: после ввода пароля приложение открыто до закрытия вкладки/браузера. */
export const APP_ACCESS_SESSION_KEY = "finance-app-access-unlocked";

/** Пароль входа в приложение (как задано владельцем). */
export const APP_ACCESS_PASSWORD = "forward unto dawn";

export function normalizeAccessPassword(input: string): string {
  return input.trim().replace(/\s+/g, " ").toLowerCase();
}

export function isAccessPasswordValid(input: string): boolean {
  return normalizeAccessPassword(input) === normalizeAccessPassword(APP_ACCESS_PASSWORD);
}

export function isAppAccessUnlocked(): boolean {
  try {
    return sessionStorage.getItem(APP_ACCESS_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function unlockAppAccess(): void {
  try {
    sessionStorage.setItem(APP_ACCESS_SESSION_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function lockAppAccess(): void {
  try {
    sessionStorage.removeItem(APP_ACCESS_SESSION_KEY);
  } catch {
    /* ignore */
  }
}
