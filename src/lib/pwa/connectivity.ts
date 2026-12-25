/**
 * Connectivity verification helper.
 * Treats navigator.onLine strictly as a hint and confirms actual reachability
 * via a fast no-store health ping to the TenderFlow origin.
 */

const DEFAULT_TIMEOUT_MS = 4500;

export async function checkRealConnectivity(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<boolean> {
  if (typeof window === "undefined") return true;

  // Fast negative hint (still avoid hanging if browser explicitly reports offline)
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`/api/health?t=${Date.now()}`, {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export type PwaPlatform =
  | "ios-safari"
  | "ios-other"
  | "android-chrome"
  | "desktop-chrome-edge"
  | "firefox"
  | "other";

export function detectPwaPlatform(): PwaPlatform {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isIOS) {
    const isSafari = /safari/.test(ua) && !/crios|fxios|edgios|opios/.test(ua);
    return isSafari ? "ios-safari" : "ios-other";
  }
  const isAndroid = /android/.test(ua);
  if (isAndroid && /chrome/.test(ua)) return "android-chrome";
  if (/firefox/.test(ua)) return "firefox";
  if (/edg\/|chrome\//.test(ua) && !/opr\//.test(ua)) return "desktop-chrome-edge";
  return "other";
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === "undefined") return false;
  const standaloneMq = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  const wcoMq = window.matchMedia?.("(display-mode: window-controls-overlay)").matches ?? false;
  const iosStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone,
  );
  return standaloneMq || wcoMq || iosStandalone;
}
