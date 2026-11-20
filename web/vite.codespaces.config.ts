import { defineConfig, mergeConfig } from "vite";
import baseConfig from "./vite.config";

// Keep browser API requests on the forwarded frontend origin.
export default mergeConfig(baseConfig, defineConfig({
  define: {
    "import.meta.env.VITE_FINANCE_API_BASE_URL": JSON.stringify("/"),
  },
  server: {
    host: "0.0.0.0",
    proxy: {
      "/api": "http://127.0.0.1:18080",
      "/health": "http://127.0.0.1:18080",
      "/db/health": "http://127.0.0.1:18080",
    },
  },
}));
