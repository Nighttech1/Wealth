import { SynchronizationProvider } from "./context/SynchronizationContext";
import { ValuationProvider } from "./context/ValuationContext";
import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { TInvestPage } from "./components/TInvestPage";
import { TransactionsPage } from "./components/TransactionsPage";
import { AppRestoreProvider } from "./context/AppRestoreContext";
import { CloudSyncProvider } from "./context/CloudSyncContext";
import { PortfolioProvider } from "./context/PortfolioContext";
import { SettingsProvider } from "./context/SettingsContext";
import { DashboardDataProvider } from "./context/DashboardDataContext";
import { BudgetProvider } from "./context/BudgetContext";
import { AppLayout } from "./components/AppLayout";
import { AssetsDashboard } from "./components/AssetsDashboard";
import { BudgetDashboard } from "./components/BudgetDashboard";
import { SettingsDashboard } from "./components/SettingsDashboard";
import { ScenarioProvider } from "./context/ScenarioContext";
import { ScenariosCompareDashboard } from "./components/scenarios/ScenariosCompareDashboard";
import { ComparisonWorkspacePage } from "./components/scenarios/ComparisonWorkspacePage";
import {
  loadAutoBackupInterval,
  runAutoBackupIfDue,
} from "./services/appBackup";

function ForecastRedirect() {
  return <Navigate to={{pathname:"/forecast", search:useLocation().search}} replace />;
}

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
  useEffect(() => {
    void fetch("/api/v1/session/refresh", { method: "POST" }).catch(() => undefined);
  }, []);

  return (
    <AppRestoreProvider>
    <CloudSyncProvider>
    <SynchronizationProvider><SettingsProvider><ValuationProvider>
      <ScenarioProvider>
      <PortfolioProvider>
      <BudgetProvider>
      <DashboardDataProvider>
      <BrowserRouter>
        <AutoBackupRunner />
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<AssetsDashboard showEmpty={false} />} />
            <Route path="/investments/tbank" element={<TInvestPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/budget" element={<BudgetDashboard />} />
            <Route path="/parsing" element={<Navigate to="/transactions" replace />} />
            <Route path="/forecast" element={<ScenariosCompareDashboard />} />
            <Route path="/scenarios/compare" element={<ForecastRedirect />} />
            <Route path="/scenarios/compare/:sessionId" element={<ComparisonWorkspacePage />} />
            <Route path="/settings" element={<SettingsDashboard />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
      </DashboardDataProvider>
      </BudgetProvider>
      </PortfolioProvider>
      </ScenarioProvider>
    </ValuationProvider></SettingsProvider></SynchronizationProvider>
    </CloudSyncProvider>
    </AppRestoreProvider>
  );
}
