import { useEffect, useRef } from "react";
import { useAppRestore } from "../context/AppRestoreContext";
import { useCloudSync } from "../context/CloudSyncContext";
import { copyMarketCategoriesToAssets } from "../utils/copyMarketCategoriesToAssets";

/** Одноразовое копирование заполненных категорий фин. рынка в «Активы» после синхронизации. */
export function MarketToAssetsMigrator() {
  const { ready, pushToServer } = useCloudSync();
  const { reloadFromLocalStorage } = useAppRestore();
  const ranRef = useRef(false);

  useEffect(() => {
    if (!ready || ranRef.current) return;
    ranRef.current = true;

    const { changed } = copyMarketCategoriesToAssets();
    if (!changed) return;

    reloadFromLocalStorage();
    void pushToServer();
  }, [ready, pushToServer, reloadFromLocalStorage]);

  return null;
}
