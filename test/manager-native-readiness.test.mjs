import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the Manager iOS manifest uses portable local package paths and the matching Capacitor version", () => {
  const manifest = read("apps/manager-mobile/ios/App/CapApp-SPM/Package.swift");
  const paths = [...manifest.matchAll(/\bpath:\s*"([^"]+)"/gu)].map((match) => match[1]);
  assert.ok(paths.length > 0, "expected local native plugin packages");
  for (const path of paths) {
    assert.match(path, /^\.\.\/\.\.\/\.\.\/node_modules\//u, path);
    assert.ok(!path.includes("\\"), "local package paths must use forward slashes");
  }
  const dependencies = JSON.parse(read("apps/manager-mobile/package.json")).dependencies;
  const capacitor = manifest.match(/capacitor-swift-pm\.git", exact: "([^"]+)"/u)?.[1];
  assert.equal(capacitor, dependencies["@capacitor/ios"]);
});

test("the native workflow checks Android and iOS without store upload or production credentials", () => {
  const workflow = read(".github/workflows/manager-native.yml");
  assert.match(workflow, /workflow_dispatch:/u);
  assert.match(workflow, /pull_request:/u);
  assert.match(workflow, /permissions:\s*\n\s+contents: read/u);
  assert.match(workflow, /:app:testDebugUnitTest :app:lintDebug :app:assembleDebug/u);
  assert.match(workflow, /runs-on: macos-15-intel\s/u, "use the Intel runner pool for iOS");
  assert.match(workflow, /xcodebuild[\s\S]*generic\/platform=iOS Simulator[\s\S]*CODE_SIGNING_ALLOWED=NO/u);
  assert.doesNotMatch(workflow, /secrets\.|pull_request_target|bundleRelease|fastlane|firebase deploy|upload-artifact/u);
});

test("the iOS target packages Firebase resources and explains both uses of camera access", () => {
  const target = read("apps/manager-mobile/ios/App/App.xcodeproj/project.pbxproj");
  const plist = read("apps/manager-mobile/ios/App/App/Info.plist");
  assert.match(target, /buildPhases\s*=\s*\([^;]*\/\* Bundle Firebase Config \*\//u);
  assert.match(target, /shellScript = "[^\r\n]*bundle-firebase-config\.sh/u);
  assert.match(plist, /<key>NSCameraUsageDescription<\/key>\s*<string>[^<]*quét mã quà[^<]*chụp ảnh kiểu tóc[^<]*đồng ý/u);
});

test("iOS config bundling only permits compile-only without a plist and rejects a different project", {
  skip: process.platform !== "darwin",
}, () => {
  const script = fileURLToPath(new URL("../apps/manager-mobile/ios/App/scripts/bundle-firebase-config.sh", import.meta.url));
  const scratch = mkdtempSync(join(tmpdir(), "manager-ios-config-"));
  const outputDir = join(scratch, "out");
  const resources = join(outputDir, "App.app");
  const source = join(scratch, "App", "GoogleService-Info.plist");
  const destination = join(resources, "GoogleService-Info.plist");
  const env = {
    ...process.env,
    SRCROOT: scratch,
    TARGET_BUILD_DIR: outputDir,
    UNLOCALIZED_RESOURCES_FOLDER_PATH: "App.app",
    CONFIGURATION: "Debug",
    CODE_SIGNING_ALLOWED: "NO",
    PRODUCT_BUNDLE_IDENTIFIER: "vn.haircut.manager",
    HAIRCUT_FIREBASE_PROJECT_ID: "haircut-example-test",
  };
  const build = (platform, overrides = {}) => spawnSync("/bin/sh", [script], {
    env: { ...env, PLATFORM_NAME: platform, ...overrides },
    encoding: "utf8",
  });
  const fixture = (project, bundle = "vn.haircut.manager") => `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>PROJECT_ID</key><string>${project}</string>
<key>BUNDLE_ID</key><string>${bundle}</string>
<key>GOOGLE_APP_ID</key><string>1:123456789012:ios:abcd</string>
</dict></plist>`;
  try {
    mkdirSync(join(scratch, "App"));
    mkdirSync(resources, { recursive: true });
    assert.equal(build("iphonesimulator").status, 0);
    assert.equal(existsSync(destination), false);
    assert.notEqual(build("iphonesimulator", { CONFIGURATION: "Release" }).status, 0);
    assert.notEqual(build("iphoneos").status, 0);
    writeFileSync(source, fixture("haircut-other-project"), "utf8");
    const wrong = build("iphoneos");
    assert.notEqual(wrong.status, 0);
    assert.match(wrong.stderr, /Firebase project does not match/u);
    assert.equal(existsSync(destination), false);
    writeFileSync(source, fixture("haircut-example-test", "vn.haircut.other"), "utf8");
    const wrongBundle = build("iphoneos");
    assert.notEqual(wrongBundle.status, 0);
    assert.match(wrongBundle.stderr, /Firebase bundle identifier does not match/u);
    writeFileSync(source, fixture("haircut-example-test"), "utf8");
    assert.notEqual(build("iphoneos", { HAIRCUT_FIREBASE_PROJECT_ID: "" }).status, 0);
    assert.equal(existsSync(destination), false);
    const correct = build("iphoneos");
    assert.equal(correct.status, 0, correct.stderr);
    assert.equal(readFileSync(destination, "utf8"), readFileSync(source, "utf8"));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
