export type Os = "mac" | "windows" | "linux" | "ios" | "android" | "unknown";
export type Arch = "arm" | "x86" | "unknown";
export type Distro = "deb" | "rpm" | "unknown";
export type Detected = { os: Os; arch: Arch; distro: Distro };

type NavigatorWithUAData = Navigator & {
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
    getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }>;
  };
};

export function detectFromStrings(
  ua: string,
  platform: string,
  maxTouchPoints = 0,
  uadMobile = false,
): Detected {
  const p = platform.toLowerCase();
  const uaLower = ua.toLowerCase();
  let os: Os = "unknown";

  // Check mobile first: iPadOS reports Macintosh in desktop mode.
  if (/iphone|ipad|ipod/.test(uaLower) || (p.startsWith("mac") && maxTouchPoints > 1)) {
    os = "ios";
  } else if (/android/.test(uaLower) || uadMobile) {
    os = "android";
  } else if (p.startsWith("mac") || /mac os x/.test(uaLower)) {
    os = "mac";
  } else if (p.startsWith("win") || /windows/.test(uaLower)) {
    os = "windows";
  } else if (/linux|x11|cros/.test(`${p} ${uaLower}`)) {
    os = "linux";
  }

  const distro: Distro = /fedora|red hat|rhel|opensuse|suse|centos|rocky|alma/.test(uaLower)
    ? "rpm"
    : /ubuntu|debian|mint|pop!?_os/.test(uaLower)
      ? "deb"
      : "unknown";

  const arch: Arch = /arm64|aarch64/.test(uaLower) ? "arm" : "unknown";
  return { os, arch, distro };
}

export function detectSync(nav: Navigator = navigator): Detected {
  const uad = (nav as NavigatorWithUAData).userAgentData;
  return detectFromStrings(
    nav.userAgent || "",
    uad?.platform || nav.platform || "",
    nav.maxTouchPoints || 0,
    Boolean(uad?.mobile),
  );
}

export async function detectArch(): Promise<Arch> {
  if (typeof navigator === "undefined") return "unknown";
  const uad = (navigator as NavigatorWithUAData).userAgentData;
  if (!uad?.getHighEntropyValues) return "unknown";
  try {
    const { architecture } = await uad.getHighEntropyValues(["architecture"]);
    return architecture === "arm" ? "arm" : architecture === "x86" ? "x86" : "unknown";
  } catch {
    return "unknown";
  }
}
