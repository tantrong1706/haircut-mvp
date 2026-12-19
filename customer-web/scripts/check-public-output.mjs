import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const root = new URL("../www/", import.meta.url);
const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
const banned =
  /staff@haircut\.demo|demo-staff|mock-session|mock-customer|demo-branch-token|demo-salon-token|web-test-uid|Mã quà demo|Khách demo|Nhân viên demo|Không đồng bộ được phiên khách\.|dùng fallback để test nội bộ|BEGIN (?:RSA |EC )?PRIVATE KEY|GOOGLE_APPLICATION_CREDENTIALS|QR_SIGNING_SECRET|SENTRY_AUTH_TOKEN|sourceMappingURL=/u;
if (!files.some((f) => f.name === "index.html") || !files.some((f) => f.name.endsWith(".js")))
  throw new Error("Web output missing");
const unsafe = files.filter(
  (f) =>
    /(?:^\.env|\.(?:map|pem|p12|key|log|bak|ts|tsx|zip)$)/iu.test(f.name) ||
    (/\.(?:html|js|json|css|svg|webmanifest)$/iu.test(f.name) &&
      banned.test(readFileSync(join(f.parentPath, f.name), "utf8"))),
);
if (unsafe.length)
  throw new Error("Unexpected production content: " + unsafe.map((f) => f.name).join(", "));
console.log("Production output checks passed:", files.length, "files");
