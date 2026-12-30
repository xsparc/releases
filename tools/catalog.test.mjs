import test from "node:test";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { current } from "./catalog.mjs";

const file = (platform, format, version = "1.0.0", arch = "arm64") => ({
  type: "release", platform, format, version, arch, channel: "stable",
  date: "2025-01-01", notes: "Test fixture", requirements: "Test fixture",
  bytes: 12, sha256: "0".repeat(64),
  url: "https://github.com/xsparc/releases/releases/download/example-" +
    platform + "-v" + version + "/example-" + version + "-" + arch + "." + format,
});
function link(platform, format, url) {
  const { bytes, sha256, ...event } = file(platform, format);
  return { ...event, arch: "universal", url };
}
const index = (first, ...events) => current({
  schema: 1, slug: "example", name: "Example",
  platform: first.platform, events: [first, ...events],
});

test("browser and store destinations have no package metadata", () => {
  for (const event of [
    link("web", "web", "https://example.org/play/"),
    link("ios", "app-store", "https://apps.apple.com/app/id123456789"),
    link("android", "google-play", "https://play.google.com/store/apps/details?id=org.example"),
    link("linux", "flathub", "https://flathub.org/apps/org.example.App"),
    link("linux", "snap", "https://snapcraft.io/example"),
    link("windows", "microsoft-store", "https://apps.microsoft.com/detail/EXAMPLE"),
  ]) {
    assert.equal(index(event).length, 1);
    assert.throws(() => index({ ...event, bytes: 12 }));
  }
});

test("independent packages, CPUs and channels stay visible", () => {
  const stable = file("linux", "deb");
  const beta = { ...file("linux", "deb", "2.0.0"), channel: "beta" };
  const next = file("linux", "deb", "1.1.0");
  const x64 = file("linux", "deb", "1.0.0", "x64");
  const rpm = file("linux", "rpm");
  assert.equal(index(stable, x64, rpm, beta, next).length, 4);
  assert.equal(index(file("windows", "msi")).length, 1);
  assert.equal(index(file("android", "apk")).length, 1);
  const withdrawal = { type: "withdraw", date: "2025-01-03",
    release: "linux/deb/arm64/stable/1.1.0", reason: "Test withdrawal" };
  assert.equal(index(stable, next, withdrawal)[0][3], index(stable)[0][3]);
  assert.throws(() => index(stable, withdrawal));
});

test("reject mismatched files, versions, stores and channels", () => {
  const a = file("android", "apk");
  for (const changes of [
    { format: "exe" }, { bytes: 0 }, { sha256: "invalid" },
    { url: a.url.replace("example-android", "another-android") },
    { url: a.url + "?temporary=1" }, { channel: "test" },
  ]) assert.throws(() => index({ ...a, ...changes }));
  assert.throws(() => index({ ...a, notes: "Debug-signed build" }));
  assert.throws(() => index(a, a));
  assert.throws(() => index(a, { ...a, channel: "beta" }));
  assert.throws(() => index(link("ios", "app-store", "https://example.org/app/id123")));
});

test("directory check catches drift, recovers and refuses ambiguous markers", t => {
  const root = mkdtempSync(join(tmpdir(), "catalog-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "tools"));
  mkdirSync(join(root, "catalog", "example"), { recursive: true });
  copyFileSync(new URL("./catalog.mjs", import.meta.url), join(root, "tools", "catalog.mjs"));
  const doc = { schema: 1, slug: "example", platform: "android", name: "Example",
    events: [file("android", "apk")] };
  writeFileSync(join(root, "catalog/example/android.json"), JSON.stringify(doc));
  const readme = join(root, "README.md");
  const run = flag => spawnSync(process.execPath, ["tools/catalog.mjs", flag],
    { cwd: root, encoding: "utf8" });
  const stale = "Header\n<!-- catalog:start -->\nOld\n<!-- catalog:end -->\nFooter\n";
  writeFileSync(readme, stale);
  assert.equal(run("--check").status, 1);
  assert.equal(readFileSync(readme, "utf8"), stale);
  const write = run("--write");
  assert.equal(write.status, 0, write.stderr);
  const updated = readFileSync(readme, "utf8");
  assert.match(updated, /Example.*Android.*1\.0\.0/);
  assert.ok(updated.startsWith("Header\n") && updated.endsWith("Footer\n"));
  assert.equal(run("--check").status, 0);
  for (const bad of [updated + stale, updated + "<!-- catalog:end -->",
    "<!-- catalog:end -->\n<!-- catalog:start -->", "Header"]) {
    writeFileSync(readme, bad);
    for (const flag of ["--check", "--write"]) {
      assert.equal(run(flag).status, 1);
      assert.equal(readFileSync(readme, "utf8"), bad);
    }
  }
});
