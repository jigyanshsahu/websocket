import { apiService } from "./api";
import { IceServerConfig } from "../types";

const DEFAULT_ICE_SERVERS: IceServerConfig[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

let cachedServers: IceServerConfig[] | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

export async function getIceServers(): Promise<IceServerConfig[]> {
  if (cachedServers && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedServers;
  }
  try {
    const servers = await apiService.fetchIceConfig();
    if (Array.isArray(servers) && servers.length > 0) {
      cachedServers = servers;
      cachedAt = Date.now();
      return servers;
    }
  } catch {
    // Fall back to default public STUN servers
  }
  return DEFAULT_ICE_SERVERS;
}
