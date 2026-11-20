import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  restoreBackupBundle,
  type AppBackupBundle,
} from "../services/appBackup";
import { pushCloudStateAfterRestore } from "../services/cloudSync";

export const APP_RESTORE_EVENT = "finance-app-restored";

interface AppRestoreContextValue {
  /** 0 = начальная загрузка; >0 = после каждого восстановления бэкапа */
  restoreGeneration: number;
  restoreFromBundle: (bundle: AppBackupBundle) => void;
  /** Перечитать все контексты из localStorage (после облачной синхронизации) */
  reloadFromLocalStorage: () => void;
}

const AppRestoreContext = createContext<AppRestoreContextValue | null>(null);

export function AppRestoreProvider({ children }: { children: ReactNode }) {
  const [restoreGeneration, setRestoreGeneration] = useState(0);

  const bumpRestoreGeneration = useCallback(() => {
    setRestoreGeneration((g) => {
      const next = g + 1;
      window.dispatchEvent(
        new CustomEvent(APP_RESTORE_EVENT, { detail: { generation: next } }),
      );
      return next;
    });
  }, []);

  const restoreFromBundle = useCallback((bundle: AppBackupBundle) => {
    restoreBackupBundle(bundle);
    bumpRestoreGeneration();
    void pushCloudStateAfterRestore();
  }, [bumpRestoreGeneration]);

  const reloadFromLocalStorage = useCallback(() => {
    bumpRestoreGeneration();
  }, [bumpRestoreGeneration]);

  const value = useMemo(
    () => ({ restoreGeneration, restoreFromBundle, reloadFromLocalStorage }),
    [restoreGeneration, restoreFromBundle, reloadFromLocalStorage],
  );

  return (
    <AppRestoreContext.Provider value={value}>{children}</AppRestoreContext.Provider>
  );
}

export function useAppRestore(): AppRestoreContextValue {
  const ctx = useContext(AppRestoreContext);
  if (!ctx) {
    throw new Error("useAppRestore must be used within AppRestoreProvider");
  }
  return ctx;
}

/** Безопасный хук для компонентов вне провайдера (не используется) */
export function useAppRestoreOptional(): AppRestoreContextValue | null {
  return useContext(AppRestoreContext);
}
