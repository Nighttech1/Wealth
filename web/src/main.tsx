import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { applyDemoDataWipeIfNeeded } from "./utils/demoDataWipe";
import App from "./App";
import "./index.css";

applyDemoDataWipeIfNeeded();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
