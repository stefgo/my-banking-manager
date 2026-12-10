// Runs before every test file of the project "web-ui": fills what jsdom lacks and leaves every test
// with an empty cache, no open window and nothing stored in the browser.

import "../zodConfig";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { queryClient } from "../lib/queries";
import { getUi, ui } from "../lib/ui";
import { checkApi } from "./fakeApi";

// What the layout code asks the browser and jsdom does not answer
if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
        ({
            matches: false,
            media: query,
            onchange: null,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            addListener: () => undefined,
            removeListener: () => undefined,
            dispatchEvent: () => false,
        }) as MediaQueryList;
}
class NoResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
window.ResizeObserver ??= NoResizeObserver;
Element.prototype.scrollIntoView ??= () => undefined;
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => undefined;
if (!("fonts" in document)) Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() } });
window.scrollTo = () => undefined;
window.scrollBy = () => undefined;

/** A WebSocket that never connects: the server's events are not part of these tests. */
class SilentSocket {
    static readonly OPEN = 1;
    readyState = 0;
    onopen = null;
    onmessage = null;
    onclose = null;
    send(): void {}
    close(): void {}
}
// Set directly: `checkApi` takes back what tests stubbed with vi.stubGlobal
window.WebSocket = SilentSocket as unknown as typeof WebSocket;

beforeEach(() => {
    localStorage.clear();
});

afterEach(() => {
    cleanup();
    queryClient.clear();
    const s = getUi();
    for (const t of s.toasts) ui.dismissToast(t.id);
    ui.close();
    ui.openTx(null);
    ui.openOrder(null);
    ui.openTransfer(null);
    ui.showTransferForm(false);
    ui.prefillTransfer(null);
    ui.clearPick();
    ui.clearSearches();
    ui.setPrivacy(false);
    checkApi();
});
