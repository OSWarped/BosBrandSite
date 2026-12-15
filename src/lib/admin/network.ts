import { BlockList, isIP } from "node:net";

/**
 * Which networks may reach /admin (ADMIN_ALLOWED_NETWORKS, e.g.
 * "192.168.20.0/24"). Used by src/proxy.ts.
 *
 * This is a second layer, not the main one. The address comes from the
 * X-Forwarded-For header, which a client connecting straight to Next.js can
 * set itself. It is trustworthy only when every route to the site either
 * stays inside the home network (today: port 3010 is LAN-only and not
 * forwarded by the router) or passes through nginx configured to overwrite
 * X-Forwarded-For and to deny /admin from outside. The real gates are the
 * network itself and the admin password. See docs/admin.md.
 */
export function parseNetworks(spec: string): BlockList {
  const list = new BlockList();
  const entries = spec
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (entries.length === 0) throw new Error("no networks given");
  for (const entry of entries) {
    const [address, prefixText] = entry.split("/");
    const family = isIP(address);
    const prefix = Number(prefixText);
    if (!family || prefixText === undefined || !Number.isInteger(prefix) || prefix < 0 || prefix > (family === 4 ? 32 : 128)) {
      throw new Error(`"${entry}" is not a network in CIDR form, like 192.168.20.0/24`);
    }
    list.addSubnet(address, prefix, family === 4 ? "ipv4" : "ipv6");
  }
  return list;
}

/** The first address in X-Forwarded-For, without an IPv6 zone or IPv4-mapped prefix. */
export function clientAddress(forwardedFor: string | null): string | null {
  const first = forwardedFor?.split(",")[0]?.trim();
  if (!first) return null;
  const address = first.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, "").replace(/%.*$/, "");
  return isIP(address) ? address : null;
}

export function isAllowed(networks: BlockList, address: string | null): boolean {
  if (!address) return false;
  const family = isIP(address);
  if (!family) return false;
  return networks.check(address, family === 4 ? "ipv4" : "ipv6");
}
