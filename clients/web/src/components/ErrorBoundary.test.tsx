import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getUi, ui } from "../lib/ui";
import { fakeApi } from "../testing/fakeApi";
import { renderApp } from "../testing/renderApp";
import { ErrorBoundary } from "./ErrorBoundary";

// Parts of the app that fail on purpose while the flag is set
const fail = vi.hoisted(() => ({ dialog: false, page: false, sidebar: false }));
vi.mock("../dialogs/Sync", () => ({
    SyncDialog: () => {
        if (fail.dialog) throw new Error("Dialog kaputt");
        return <div role="dialog">Abruf</div>;
    },
}));
vi.mock("../pages/Orders", () => ({
    OrdersPage: () => {
        if (fail.page) throw new Error("Seite kaputt");
        return <h1>Aufträge im Test</h1>;
    },
}));
vi.mock("../shell/Sidebar", async (original) => {
    const real = await original<typeof import("../shell/Sidebar")>();
    return {
        ...real,
        Sidebar: (props: Parameters<typeof real.Sidebar>[0]) => {
            if (fail.sidebar) throw new Error("Rahmen kaputt");
            return real.Sidebar(props);
        },
    };
});

function Boom({ when }: { when: boolean }) {
    if (when) throw new Error("kaputt");
    return <p>läuft</p>;
}

beforeEach(() => {
    // React reports caught errors on the console; that is expected here
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    fail.dialog = fail.page = fail.sidebar = false;
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("ErrorBoundary", () => {
    it("shows the fallback instead of children that fail, and says so once", () => {
        const onError = vi.fn();
        render(
            <ErrorBoundary fallback={<p>Ersatz</p>} onError={onError}>
                <Boom when />
            </ErrorBoundary>,
        );
        expect(screen.getByText("Ersatz")).toBeTruthy();
        expect(onError).toHaveBeenCalledTimes(1);
    });

    it("renders the children again for a new reset key", () => {
        const { rerender } = render(
            <ErrorBoundary resetKey={1}>
                <Boom when />
            </ErrorBoundary>,
        );
        expect(screen.queryByText("läuft")).toBeNull();
        rerender(
            <ErrorBoundary resetKey={1}>
                <Boom when={false} />
            </ErrorBoundary>,
        );
        expect(screen.queryByText("läuft")).toBeNull();
        rerender(
            <ErrorBoundary resetKey={2}>
                <Boom when={false} />
            </ErrorBoundary>,
        );
        expect(screen.getByText("läuft")).toBeTruthy();
    });
});

describe("errors in the app", () => {
    it("close a dialog that fails, with a message; the app goes on", async () => {
        fakeApi();
        await renderApp("/");
        await screen.findByRole("navigation", { name: "Navigation" });
        fail.dialog = true;
        act(() => ui.open({ kind: "sync" }));
        expect(await screen.findByText("Das Fenster konnte nicht angezeigt werden.")).toBeTruthy();
        expect(getUi().dialog).toBeNull();
        // The next dialog opens as usual
        fail.dialog = false;
        act(() => ui.open({ kind: "sync" }));
        expect(await screen.findByRole("dialog")).toBeTruthy();
    });

    it("show a notice in place of a page that fails; trying again renders it anew", async () => {
        fakeApi();
        fail.page = true;
        await renderApp("/orders");
        expect(await screen.findByText("Hier ist etwas schiefgegangen")).toBeTruthy();
        expect(screen.getByText("Diese Seite konnte nicht angezeigt werden. Versuche es noch einmal oder lade MBM neu.")).toBeTruthy();
        fail.page = false;
        await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
        expect(await screen.findByText("Aufträge im Test")).toBeTruthy();
    });

    it("keep the navigation of a page that fails; it leads to the other pages", async () => {
        fakeApi({ transferAccounts: [] });
        fail.page = true;
        await renderApp("/orders");
        await screen.findByText("Hier ist etwas schiefgegangen");
        const nav = screen.getByRole("navigation", { name: "Navigation" });
        await userEvent.click(within(nav).getByText("Überweisen"));
        expect(await screen.findByRole("heading", { name: "Überweisung" })).toBeTruthy();
        expect(screen.queryByText("Hier ist etwas schiefgegangen")).toBeNull();
    });

    it("take the whole window only when the frame of the app fails", async () => {
        fakeApi();
        fail.sidebar = true;
        await renderApp("/");
        expect(await screen.findByText("MBM konnte nicht angezeigt werden. Lade die Seite neu, um weiterzuarbeiten.")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Neu laden" })).toBeTruthy();
        expect(screen.queryByRole("navigation", { name: "Navigation" })).toBeNull();
    });
});
