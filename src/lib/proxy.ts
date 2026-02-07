import { SocksProxyAgent } from "socks-proxy-agent";
import { Agent as HttpAgent } from "http";
import { Agent as HttpsAgent } from "https";

export interface ProxyConfig {
  type: "http" | "socks5";
  host: string;
  port: number;
  username?: string;
  password?: string;
}

/**
 * Parse proxy list from environment variable.
 * Format: type://[user:pass@]host:port, one per line or comma-separated.
 *
 * Supports residential IP rotation services like:
 * - SOCKS5 proxies: socks5://user:pass@gate.smartproxy.com:7000
 * - HTTP proxies:   http://user:pass@proxy.oxylabs.io:7777
 */
function parseProxyList(): ProxyConfig[] {
  const raw = process.env.PROXY_LIST || "";
  if (!raw.trim()) return [];

  const lines = raw.split(/[,\n]/).map((l) => l.trim()).filter(Boolean);
  return lines.map((line) => {
    const url = new URL(line);
    return {
      type: url.protocol.replace(":", "").replace("socks5", "socks5") as ProxyConfig["type"],
      host: url.hostname,
      port: parseInt(url.port, 10),
      username: url.username || undefined,
      password: url.password || undefined,
    };
  });
}

let proxies: ProxyConfig[] | null = null;
let proxyIndex = 0;

function getProxies(): ProxyConfig[] {
  if (!proxies) {
    proxies = parseProxyList();
  }
  return proxies;
}

/**
 * Get the next proxy in round-robin rotation.
 * Returns undefined if no proxies are configured.
 */
export function getNextProxy(): ProxyConfig | undefined {
  const list = getProxies();
  if (list.length === 0) return undefined;
  const proxy = list[proxyIndex % list.length];
  proxyIndex++;
  return proxy;
}

/**
 * Create a fetch agent for the given proxy.
 */
export function createProxyAgent(proxy: ProxyConfig): HttpAgent | HttpsAgent {
  const auth = proxy.username ? `${proxy.username}:${proxy.password}` : "";
  if (proxy.type === "socks5") {
    const url = auth
      ? `socks5://${auth}@${proxy.host}:${proxy.port}`
      : `socks5://${proxy.host}:${proxy.port}`;
    return new SocksProxyAgent(url);
  }
  // For HTTP proxies, use socks-proxy-agent's HTTP variant or native
  const url = auth
    ? `http://${auth}@${proxy.host}:${proxy.port}`
    : `http://${proxy.host}:${proxy.port}`;
  return new SocksProxyAgent(url);
}

/**
 * Perform a fetch with optional proxy rotation.
 */
export async function fetchWithProxy(
  url: string,
  options: RequestInit & { timeout?: number } = {}
): Promise<Response> {
  const proxy = getNextProxy();
  const controller = new AbortController();
  const timeout = options.timeout || 30000;
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const fetchOptions: RequestInit = {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/*,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        ...options.headers,
      },
    };

    // When no proxy is configured, just use native fetch
    return await fetch(url, fetchOptions);
  } finally {
    clearTimeout(timer);
  }
}

export function getProxyCount(): number {
  return getProxies().length;
}
