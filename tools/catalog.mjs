// Build the public directory from reviewed release records. No network or publishing.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const releases = "https://github.com/xsparc/releases/releases";
const platforms = {
  web: ["Web apps", "web"],
  android: ["Android", "apk", "google-play"],
  ios: ["iPhone", "app-store"],
  linux: ["Linux", "AppImage", "deb", "rpm", "tar.gz", "zip", "flathub", "snap"],
  windows: ["Windows", "exe", "msi", "msix", "zip", "microsoft-store"],
};
const links = {
  web: ["Open app"],
  "google-play": ["Google Play", "play.google.com", /^\/store\/apps\/details\?id=[\w.]+$/],
  "app-store": ["App Store", "apps.apple.com", /^\/(?:[a-z]{2}\/)?app\/(?:[\w-]+\/)?id\d+\/?$/],
  flathub: ["Flathub", "flathub.org", /^\/apps\/[\w.-]+\/?$/],
  snap: ["Snap Store", "snapcraft.io", /^\/[\w-]+\/?$/],
  "microsoft-store": ["Microsoft Store", "apps.microsoft.com", /^\/detail\/[\w-]+\/?$/],
};

const text = (v) => typeof v === "string" && v.length > 0 && v === v.trim();
const key = (e) => [e.platform, e.format, e.arch, e.channel].join("/");
function version(v) {
  assert.match(v, /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){1,3}$/, "Invalid version");
  return v.split(".").concat("0", "0").slice(0, 4).map(x => x.padStart(9, "0")).join("");
}

function delivery(e, tag) {
  const u = new URL(e.url);
  assert(u.protocol === "https:" && !u.username && !u.password && !u.port && !u.hash);
  assert(u.hostname.includes(".") && !/[\s()|<>\\]/.test(e.url));
  assert(e.url.startsWith("https://" + u.hostname + "/"), "Expected canonical host");
  assert(!u.search || e.format === "google-play", "Use permanent URLs");
  if (Object.hasOwn(links, e.format)) {
    const [label, host, path] = links[e.format];
    assert.equal(e.arch, "universal");
    assert(!("bytes" in e || "sha256" in e));
    if (host) assert(u.hostname === host && path.test(u.pathname + u.search), "Wrong store");
    return label;
  }
  const file = u.pathname.split("/").at(-1);
  assert.equal(e.url, releases + "/download/" + tag + "/" + file, "Wrong release URL");
  assert(/^[\w.-]+$/.test(file) && file.endsWith("." + e.format) && file.includes(e.version));
  assert(Number.isSafeInteger(e.bytes) && e.bytes > 0 && e.bytes < 2 ** 31, "Invalid package size");
  assert.match(e.sha256, /^[0-9a-f]{64}$/);
  const size = e.bytes < 1048576 ? e.bytes + " B" : Math.round(e.bytes / 1048576) + " MiB";
  return (e.format === "AppImage" ? e.format : e.format.toUpperCase()) + " · " + e.arch.toUpperCase() + " · " + size;
}

export function current(doc) {
  const { schema, slug, name, platform, events } = doc;
  assert.equal(schema, 1);
  assert.match(slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert(slug.length <= 48 && text(name) && !/[\r\n|<>\[\]]/.test(name));
  assert(Object.hasOwn(platforms, platform) && Array.isArray(events) && events.length);
  const [label, ...formats] = platforms[platform];
  const all = new Map(), last = new Map(), tags = new Map(), files = new Set();
  let date = "";
  for (const e of events) {
    assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(e.date).toISOString().slice(0, 10), e.date);
    assert(e.date >= date && e.date <= new Date().toISOString().slice(0, 10), "Invalid event order or future date");
    date = e.date;
    if (e.type === "withdraw") {
      assert(text(e.reason) && all.delete(e.release), "Unknown or repeated withdrawal");
      continue;
    }
    assert.equal(e.type, "release");
    assert.equal(e.platform, platform);
    assert(formats.includes(e.format), "Unsupported format");
    assert(["stable", "beta"].includes(e.channel));
    assert(["arm64", "x64", "armv7", "x86", "universal"].includes(e.arch));
    assert(text(e.requirements) && text(e.notes) && (!("build" in e) || text(e.build)));
    const tag = slug + "-" + platform + "-v" + e.version;
    const group = e.channel + "/" + date;
    assert(!tags.has(tag) || tags.get(tag) === group, "Mixed channels or dates under one tag");
    tags.set(tag, group);
    const stream = key(e), v = version(e.version);
    assert(!last.has(stream) || last.get(stream) < v, "Versions must increase");
    last.set(stream, v);
    const action = delivery(e, tag);
    if (e.sha256) {
      assert(!files.has(e.url), "Repeated package URL");
      files.add(e.url);
    }
    let status = e.channel === "beta" ? "Public test build" : "Stable";
    if (/\bdebug-signed\b/i.test(e.notes)) {
      assert.equal(e.channel, "beta", "Debug-signed packages require the test channel");
      status += " · Debug-signed";
    }
    const row = [name, label, status, "[" + e.version + "](" + releases + "/tag/" + tag + ")",
      "[" + action + "](" + e.url + ")", e.date];
    all.set(stream + "/" + e.version, {stream, row});
  }
  return [...new Map([...all.values()].map(x => [x.stream, x.row])).values()];
}

function update(write) {
  const dir = join(root, "catalog");
  const rows = [];
  for (const slug of readdirSync(dir).sort()) {
    let name;
    for (const file of readdirSync(join(dir, slug)).sort()) {
      const doc = JSON.parse(readFileSync(join(dir, slug, file), "utf8"));
      assert.equal(slug, doc.slug);
      assert.equal(file, doc.platform + ".json");
      name ??= doc.name;
      assert.equal(name, doc.name);
      rows.push(...current(doc));
    }
  }
  rows.sort((a, b) => a[0].localeCompare(b[0], "en") || a[1].localeCompare(b[1], "en") || b[2].localeCompare(a[2], "en"));
  const table = rows.length ? [
    "| Project | Platform | Channel | Release notes | Get the app | Date |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map(row => "| " + row.join(" | ") + " |"),
  ].join("\n") : "No published packages yet.";
  const path = join(root, "README.md");
  const before = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  const marker = /<!-- catalog:start -->[\s\S]*?<!-- catalog:end -->/;
  assert.equal(before.split("<!-- catalog:start -->").length, 2, "Expected one start marker");
  assert.equal(before.split("<!-- catalog:end -->").length, 2, "Expected one end marker");
  assert(marker.test(before), "Reversed catalogue markers");
  const after = before.replace(marker, () => "<!-- catalog:start -->\n" + table + "\n<!-- catalog:end -->");
  if (write) writeFileSync(path, after);
  else assert(before === after, "Stale directory. Run node tools/catalog.mjs --write");
  console.log("Verified " + rows.length + " active catalogue entries.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert(["--check", "--write"].includes(process.argv[2]), "Use --check or --write");
  update(process.argv[2] === "--write");
}
