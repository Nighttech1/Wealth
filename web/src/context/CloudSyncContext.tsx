import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useBalances, useDashboardAccessDenied, useOperationHistory } from "./DashboardDataContext";
import { OpeningBalances } from "../components/OpeningBalances";
import { useAppRestore } from "./AppRestoreContext";
import {
  installCloudSyncHooks,
  pullCloudState,
  pushCloudState,
  setCloudSyncStatusCallback,
  syncOnStartup,
  type CloudSyncStatus,
} from "../services/cloudSync";

interface CloudSyncContextValue {
  ready: boolean;
  status: CloudSyncStatus;
  lastSyncAt: string | null;
  statusMessage: string | null;
  pushToServer: () => Promise<boolean>;
  pullFromServer: () => Promise<boolean>;
}

const CloudSyncContext = createContext<CloudSyncContextValue | null>(null);

function formatSyncTime(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return null;
  }
}

export function CloudSyncProvider({ children }: { children: ReactNode }) {
  const { reloadFromLocalStorage } = useAppRestore();
  const [ready, setReady] = useState(false);
  const denied = useDashboardAccessDenied();
  const accounts = useBalances();
  const history = useOperationHistory();
  const [status, setStatus] = useState<CloudSyncStatus>("syncing");
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setCloudSyncStatusCallback((next, meta) => {
      setStatus(next);
      if (meta?.lastSyncAt !== undefined) setLastSyncAt(meta.lastSyncAt ?? null);
      if (meta?.message !== undefined) setStatusMessage(meta.message ?? null);
    });
    return () => setCloudSyncStatusCallback(null);
  }, []);

  useEffect(() => {
    installCloudSyncHooks();
    void (async () => {
      const { dataApplied } = await syncOnStartup();
      if (dataApplied) {
        reloadFromLocalStorage();
      }
      setReady(true);
    })();
  }, [reloadFromLocalStorage]);

  const pushToServer = useCallback(async () => {
    const push = await pushCloudState();
    if (push.remoteApplied) reloadFromLocalStorage();
    return push.ok || push.remoteApplied;
  }, [reloadFromLocalStorage]);

  const pullFromServer = useCallback(async () => {
    const ok = await pullCloudState();
    if (ok) reloadFromLocalStorage();
    return ok;
  }, [reloadFromLocalStorage]);

  const value = useMemo(
    () => ({
      ready,
      status,
      lastSyncAt,
      statusMessage,
      pushToServer,
      pullFromServer,
    }),
    [ready, status, lastSyncAt, statusMessage, pushToServer, pullFromServer],
  );

  if (denied) {
    return <main className="grid min-h-screen place-content-center gap-4 bg-canvas px-4 text-center">
      <p className="text-slate-300">Для доступа к финансам требуется вход владельца.</p>
      <a className="text-cyan-300 underline" href="/api/v1/session/login">Войти в Wealth</a>
    </main>;
  }
  if (!ready || (!accounts.loaded && !history.months)) return <OpeningBalances />;

  return <CloudSyncContext.Provider value={value}>{children}</CloudSyncContext.Provider>;
}

export function useCloudSync(): CloudSyncContextValue {
  const ctx = useContext(CloudSyncContext);
  if (!ctx) {
    throw new Error("useCloudSync must be used within CloudSyncProvider");
  }
  return ctx;
}

export { formatSyncTime };
