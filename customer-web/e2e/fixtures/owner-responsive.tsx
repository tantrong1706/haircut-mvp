import React from "react";
import { createRoot } from "react-dom/client";
import { OwnerPage } from "../../src/pages/OwnerPage";
import { StaffPage } from "../../src/pages/StaffPage";
import "../../src/styles/global.css";
import "../../src/styles/home.css";
import "../../src/styles/scan-entry.css";
import "../../src/styles/staff.css";
import "../../src/styles/owner.css";
import "../../src/styles/rewards.css";
import "../../src/styles/barber-web.css";
import "../../src/styles/customer.css";
import "../../src/styles/salon-ui.css";
import "../../src/styles/tet/theme.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <div className="app-shell ops-shell">
      <main className="app-main wide-main">
        {new URLSearchParams(location.search).has("staff") ? (
          <StaffPage
            currentUser={{
              uid: "staff-fixture",
              role: "staff",
              salonId: "fixture-owner-salon-not-an-account-number",
              name: "An",
              avatarUrl: "",
              isActive: true,
              branchId: "branch-fixture",
              branchIds: ["branch-fixture"],
              canRedeemRewards: true,
            }}
          />
        ) : (
          <OwnerPage
            currentUser={{
              uid: "fixture-owner",
              salonId: "fixture-owner-salon-not-an-account-number",
              name: "Chủ salon mẫu",
              role: "owner",
              isActive: true,
              avatarUrl: "",
            }}
          />
        )}
      </main>
    </div>
  </React.StrictMode>,
);
