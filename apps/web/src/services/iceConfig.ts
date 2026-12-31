import { IceServerConfig } from "@/types";
import { apiService } from "./api";

const DEFAULT_STUN_SERVERS: IceServerConfig[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

let cachedServers: IceServerConfig[] | null = null;
let cacheExpiresAt = 0;

export async function getIceServers(): Promise<IceServerConfig[]> {
  if (cachedServers && Date.now() < cacheExpiresAt) {
    return cachedServers;
  }
  try {
    const servers = await apiService.fetchIceConfig();
    if (Array.isArray(servers) && servers.length > 0) {
      cachedServers = servers;
      cacheExpiresAt = Date.now() + 10 * 60 * 1000;
      return servers;
    }
  } catch {
    // Fallback to public STUN
  }
  return DEFAULT_STUN_SERVERS;
}

export function clearIceServerCache() {
  cachedServers = null;
  cacheExpiresAt = 0;
}
