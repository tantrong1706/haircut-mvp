import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { PrivacyConsentControls } from "./components/PrivacyConsentControls";
import { APP_NAME } from "./config/branding";
import { initMonitoring } from "./services/monitoring";
import { registerServiceWorker } from "./services/pwa";
import "./styles/global.css";
import "./styles/home.css";
import "./styles/scan-entry.css";
import "./styles/staff.css";
import "./styles/owner.css";
import "./styles/rewards.css";
import "./styles/barber-web.css";
import "./styles/customer.css";
import "./styles/privacy.css";
import "./styles/salon-ui.css";
import "./styles/tet/theme.css";

initMonitoring();

const rootElement = document.getElementById("root") ?? document.getElementById("app");

if (!rootElement) {
  throw new Error(`Không tìm thấy phần tử gốc để khởi động ${APP_NAME}.`);
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
      <PrivacyConsentControls />
    </AppErrorBoundary>
  </React.StrictMode>,
);

registerServiceWorker();
