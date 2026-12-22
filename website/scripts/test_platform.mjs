import assert from "node:assert/strict";
import { detectFromStrings } from "../lib/platform.ts";

const cases = [
  {
    name: "iPhone Safari",
    args: ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1", "iPhone", 5, true],
    want: { os: "ios", arch: "unknown", distro: "unknown" },
  },
  {
    name: "iPadOS desktop mode",
    args: ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15", "MacIntel", 5, false],
    want: { os: "ios", arch: "unknown", distro: "unknown" },
  },
  {
    name: "Android Chrome",
    args: ["Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36", "Linux armv8l", 5, true],
    want: { os: "android", arch: "unknown", distro: "unknown" },
  },
  {
    name: "Windows 11 x64",
    args: ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36", "Windows", 0, false],
    want: { os: "windows", arch: "unknown", distro: "unknown" },
  },
  {
    name: "Windows ARM64",
    args: ["Mozilla/5.0 (Windows NT 10.0; ARM64; rv:132.0) Gecko/20100101 Firefox/132.0", "Win32", 0, false],
    want: { os: "windows", arch: "arm", distro: "unknown" },
  },
  {
    name: "macOS Safari",
    args: ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", "MacIntel", 0, false],
    want: { os: "mac", arch: "unknown", distro: "unknown" },
  },
  {
    name: "macOS Chrome UAD",
    args: ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36", "macOS", 0, false],
    want: { os: "mac", arch: "unknown", distro: "unknown" },
  },
  {
    name: "Ubuntu Firefox",
    args: ["Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0", "Linux x86_64", 0, false],
    want: { os: "linux", arch: "unknown", distro: "deb" },
  },
  {
    name: "Debian Chromium",
    args: ["Mozilla/5.0 (X11; Linux x86_64) Debian AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36", "Linux", 0, false],
    want: { os: "linux", arch: "unknown", distro: "deb" },
  },
  {
    name: "Fedora Firefox",
    args: ["Mozilla/5.0 (X11; Fedora; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0", "Linux x86_64", 0, false],
    want: { os: "linux", arch: "unknown", distro: "rpm" },
  },
  {
    name: "openSUSE Firefox",
    args: ["Mozilla/5.0 (X11; Linux x86_64; openSUSE) Gecko/20100101 Firefox/132.0", "Linux x86_64", 0, false],
    want: { os: "linux", arch: "unknown", distro: "rpm" },
  },
  {
    name: "ChromeOS",
    args: ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36", "Chrome OS", 0, false],
    want: { os: "linux", arch: "unknown", distro: "unknown" },
  },
  {
    name: "Linux ARM64",
    args: ["Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36", "Linux aarch64", 0, false],
    want: { os: "linux", arch: "arm", distro: "unknown" },
  },
  {
    name: "Unknown / crawler",
    args: ["Googlebot/2.1 (+http://www.google.com/bot.html)", "", 0, false],
    want: { os: "unknown", arch: "unknown", distro: "unknown" },
  },
  {
    name: "Empty strings",
    args: ["", "", 0, false],
    want: { os: "unknown", arch: "unknown", distro: "unknown" },
  },
];

for (const tc of cases) {
  const got = detectFromStrings(tc.args[0], tc.args[1], tc.args[2], tc.args[3]);
  assert.deepEqual(got, tc.want, `${tc.name}: expected ${JSON.stringify(tc.want)}, got ${JSON.stringify(got)}`);
}

console.log(`platform detection: ${cases.length}/${cases.length} cases OK`);
