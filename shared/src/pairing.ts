// Pairing an app with the server (plans/ios-app.md): the web client shows a pairing code as a QR
// code, the app scans it and exchanges the code for its own device token. The URI carries the
// server's address and the code, nothing else. An earlier form carried the device
// token itself (`token=`); the apps still read it.

export const PAIR_URI_PREFIX = "mbm://pair";

/** `mbm://pair?server=<origin>&code=<pairing code>` */
export function pairUri(server: string, code: string): string {
    return `${PAIR_URI_PREFIX}?server=${encodeURIComponent(server)}&code=${encodeURIComponent(code)}`;
}

/** Server address and code of a pairing URI, or null for anything else. */
export function parsePairUri(uri: string): { server: string; code: string } | null {
    if (!uri.startsWith(`${PAIR_URI_PREFIX}?`)) return null;
    const query = new URLSearchParams(uri.slice(PAIR_URI_PREFIX.length + 1));
    const server = query.get("server");
    const code = query.get("code");
    if (!server || !code || !/^https?:\/\/[^/]+$/.test(server)) return null;
    return { server, code };
}
