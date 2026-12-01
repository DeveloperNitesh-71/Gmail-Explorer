import "server-only";

/**
 * Validates that state-changing browser requests originate from the trusted app origin.
 */
export function verifySameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;

  if (!origin) {
    return false;
  }

  try {
    const originUrl = new URL(origin);
    if (host && originUrl.host === host) {
      return true;
    }
    if (appUrl) {
      const configuredUrl = new URL(appUrl);
      return originUrl.origin === configuredUrl.origin;
    }
    return false;
  } catch {
    return false;
  }
}
