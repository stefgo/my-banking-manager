import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** Stands in index.html for the nonce of each delivery; not a valid base64 value, so never a real one. */
const NONCE_SLOT = "%MBM_CSP_NONCE%";

/** The web client this server delivers. */
export interface WebClient {
    /** Changes with every change of the client: index.html names each script and style by its hash. */
    build: string;
    /**
     * index.html carrying the build in `<meta name="mbm-build">`, which a window compares, and `nonce`
     * in `<meta property="csp-nonce">`, which the client gives to the styles it inserts.
     */
    page(nonce: string): string;
}

/** A fresh nonce for one delivery of index.html: 128 random bits, base64. */
export const newNonce = (): string => randomBytes(16).toString("base64");

/**
 * The Content-Security-Policy of every answer. No resource from other origins. Styles from the
 * server's own files, and inserted `<style>` elements only with the nonce of the page (index.html):
 * injected CSS is blocked as well as injected scripts. Without a nonce (API, files) none at all.
 */
export function contentSecurityPolicy(nonce?: string): string {
    const style = nonce ? `style-src 'self' 'nonce-${nonce}'` : "style-src 'self'";
    return `default-src 'self'; img-src 'self' data:; ${style}; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
}

/** Reads the built client in `webRoot`; null without one (also under the Vite dev server). */
export function loadWebClient(webRoot: string): WebClient | null {
    const file = webRoot ? path.join(webRoot, "index.html") : "";
    if (!file || !existsSync(file)) return null;
    const source = readFileSync(file, "utf8");
    const build = createHash("sha256").update(source).digest("hex").slice(0, 16);
    const meta = `<meta name="mbm-build" content="${build}" />\n    <meta property="csp-nonce" nonce="${NONCE_SLOT}" />`;
    const html = source.includes("</head>") ? source.replace("</head>", `    ${meta}\n    </head>`) : `${meta}\n${source}`;
    const [before, after] = html.split(NONCE_SLOT) as [string, string];
    return { build, page: (nonce) => before + nonce + after };
}
