import { isUserDataInitialized } from "../services/appBackup";

/** Демо-данные отключены — только реальные данные пользователя */
export function shouldUseDemoSeedData(): boolean {
  return false;
}

export { isUserDataInitialized };
