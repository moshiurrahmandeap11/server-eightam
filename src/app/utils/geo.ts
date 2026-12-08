import crypto from "crypto";
import { IncomingHttpHeaders } from "http";

export interface GeoLocation {
  country: string;
  region: string | null;
  city: string | null;
}

const geoCache = new Map<string, { value: GeoLocation; expiresAt: number }>();
const GEO_TTL_MS = 24 * 60 * 60 * 1000;

export function extractClientIp(headers: IncomingHttpHeaders, fallbackIp?: string): string {
  const forwarded = headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === "string"
      ? forwarded.split(",")[0]
      : fallbackIp || "";

  const cleaned = raw.trim().replace(/^::ffff:/, "");
  return cleaned || "unknown";
}

export function buildVisitorKey(params: {
  userId?: string | null;
  ipAddress: string;
  userAgent?: string | null;
}): string {
  if (params.userId) {
    return `u:${params.userId}`;
  }
  const ua = (params.userAgent || "unknown").slice(0, 200);
  const digest = crypto
    .createHash("sha256")
    .update(`${params.ipAddress}|${ua}`)
    .digest("hex")
    .slice(0, 32);
  return `g:${digest}`;
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip || ip === "unknown" || ip === "::1" || ip === "127.0.0.1") return true;
  if (ip.startsWith("10.") || ip.startsWith("192.168.")) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

export async function resolveGeoLocation(
  ipAddress: string,
  headers: IncomingHttpHeaders
): Promise<GeoLocation> {
  const cfCountry = headers["cf-ipcountry"];
  const vercelCountry = headers["x-vercel-ip-country"];
  const vercelCity = headers["x-vercel-ip-city"];
  const vercelRegion = headers["x-vercel-ip-country-region"];

  const headerCountry =
    (typeof cfCountry === "string" && cfCountry !== "XX" ? cfCountry : null) ||
    (typeof vercelCountry === "string" ? vercelCountry : null);

  if (headerCountry) {
    return {
      country: headerCountry,
      region: typeof vercelRegion === "string" ? vercelRegion : null,
      city: typeof vercelCity === "string" ? decodeURIComponent(vercelCity) : null,
    };
  }

  if (isPrivateOrLocalIp(ipAddress)) {
    return { country: "Localhost", region: "Development", city: "Local" };
  }

  const cached = geoCache.get(ipAddress);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ipAddress)}?fields=status,country,regionName,city`,
      { signal: AbortSignal.timeout(1200) }
    );
    if (res.ok) {
      const json = (await res.json()) as {
        status?: string;
        country?: string;
        regionName?: string;
        city?: string;
      };
      if (json.status === "success" && json.country) {
        const value: GeoLocation = {
          country: json.country,
          region: json.regionName || null,
          city: json.city || null,
        };
        geoCache.set(ipAddress, { value, expiresAt: Date.now() + GEO_TTL_MS });
        return value;
      }
    }
  } catch {
    // Graceful fallback if geolocation lookup times out or fails
  }

  return { country: "Unknown", region: null, city: null };
}
