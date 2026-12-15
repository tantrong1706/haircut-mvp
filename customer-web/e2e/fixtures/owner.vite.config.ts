import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  envDir: false,
  // The staff fixture uses different service aliases; keep Vite's optimized imports separate.
  cacheDir: "node_modules/.vite-owner-fixture",
  optimizeDeps: { entries: ["e2e/fixtures/owner-responsive.html"] },
  plugins: [react()],
  resolve: {
    alias: [
      {
        // Match the same service modules from pages and extracted owner features.
        find: /^(?:\.\.\/)+services\/(?:operations|ownerWorkspace|returningCustomerPoints|customerName|customerRewardRedemption|customerPointAdjustment|manualCustomer)$/,
        replacement: fileURLToPath(new URL("./owner-operations.ts", import.meta.url)),
      },
    ],
  },
  server: { host: "127.0.0.1", port: 4176, strictPort: true },
});
