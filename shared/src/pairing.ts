// Pairing an app with the server (plans/ios-app.md): the web client shows a new device token as a
// QR code, the app scans it. The URI carries the server's address and the token, nothing else.

export const PAIR_URI_PREFIX = "mbm://pair";

/** `mbm://pair?server=<origin>&token=<device token>` */
export function pairUri(server: string, token: string): string {
    return `${PAIR_URI_PREFIX}?server=${encodeURIComponent(server)}&token=${encodeURIComponent(token)}`;
}

/** Server address and token of a pairing URI, or null for anything else. */
export function parsePairUri(uri: string): { server: string; token: string } | null {
    if (!uri.startsWith(`${PAIR_URI_PREFIX}?`)) return null;
    const query = new URLSearchParams(uri.slice(PAIR_URI_PREFIX.length + 1));
    const server = query.get("server");
    const token = query.get("token");
    if (!server || !token || !/^https?:\/\/[^/]+$/.test(server)) return null;
    return { server, token };
}
