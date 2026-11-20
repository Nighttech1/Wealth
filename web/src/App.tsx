import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppPasswordGate } from "./components/AppPasswordGate";
import { isAppAccessUnlocked } from "./utils/appAccessGate";
import { AppRestoreProvider } from "./context/AppRestoreContext";
import { CloudSyncProvider } from "./context/CloudSyncContext";
import { PortfolioProvider } from "./context/PortfolioContext";
import { SettingsProvider } from "./context/SettingsContext";
import { BudgetProvider } from "./context/BudgetContext";
import { AppLayout } from "./components/AppLayout";
import { AssetsDashboard } from "./components/AssetsDashboard";
import { BudgetDashboard } from "./components/BudgetDashboard";
import { SettingsDashboard } from "./components/SettingsDashboard";
import { ScenarioProvider } from "./context/ScenarioContext";
import { ParsingDashboard } from "./components/ParsingDashboard";
import { ScenariosCompareDashboard } from "./components/scenarios/ScenariosCompareDashboard";
import { ComparisonWorkspacePage } from "./components/scenarios/ComparisonWorkspacePage";
import { MarketToAssetsMigrator } from "./components/MarketToAssetsMigrator";
import {
  loadAutoBackupInterval,
  runAutoBackupIfDue,
} from "./services/appBackup";

function AutoBackupRunner() {
  useEffect(() => {
    const interval = loadAutoBackupInterval();
    void runAutoBackupIfDue(interval);
    if (interval === "off") return;
    const ms = interval === "daily" ? 60 * 60 * 1000 : 6 * 60 * 60 * 1000;
    const id = window.setInterval(() => {
      void runAutoBackupIfDue(loadAutoBackupInterval());
    }, ms);
    return () => window.clearInterval(id);
  }, []);
  return null;
}

export default function App() {
  const [unlocked, setUnlocked] = useState(() => isAppAccessUnlocked());

  if (!unlocked) {
    return <AppPasswordGate onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <AppRestoreProvider>
    <CloudSyncProvider>
    <SettingsProvider>
      <ScenarioProvider>
      <PortfolioProvider>
      <BudgetProvider>
      <BrowserRouter>
        <AutoBackupRunner />
        <MarketToAssetsMigrator />
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<AssetsDashboard showEmpty={false} />} />
            <Route path="/budget" element={<BudgetDashboard />} />
            <Route path="/parsing" element={<ParsingDashboard />} />
            <Route path="/scenarios/compare" element={<ScenariosCompareDashboard />} />
            <Route path="/scenarios/compare/:sessionId" element={<ComparisonWorkspacePage />} />
            <Route path="/settings" element={<SettingsDashboard />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
      </BudgetProvider>
      </PortfolioProvider>
      </ScenarioProvider>
    </SettingsProvider>
    </CloudSyncProvider>
    </AppRestoreProvider>
  );
}
