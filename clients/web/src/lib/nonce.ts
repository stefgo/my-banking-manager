// The nonce the server gives each delivery of index.html (<meta property="csp-nonce">): the
// Content-Security-Policy lets only `<style>` elements with it in (server/src/http/webclient.ts).

let cached: string | null | undefined;

/**
 * The nonce of this page; undefined without one (Vite dev server, which sends no policy). Read from the
 * property: the browser hides the value of a `nonce` attribute from the DOM.
 */
export function cspNonce(): string | undefined {
    if (cached === undefined) cached = document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.nonce || null;
    return cached ?? undefined;
}
