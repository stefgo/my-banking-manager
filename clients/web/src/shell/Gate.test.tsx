import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "../lib/queries";
import { QueryClientProvider } from "@tanstack/react-query";
import { setEventsLost } from "../lib/serverConnection";
import { Gate } from "./Gate";

// The app itself is not part of these tests: a form in its place shows whether it stays
vi.mock("./Shell", () => ({ Shell: () => <input aria-label="Name" /> }));

let reachable: boolean;
const answers: Record<string, unknown> = {};

beforeEach(() => {
    reachable = true;
    answers["/api/status"] = { state: "ready", version: "1", webTheme: "system", webBuild: null };
    answers["/api/me"] = { id: 1, name: "Anna", sessionLocked: false, sessionIdleMinutes: 10 };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
        if (!reachable) throw new TypeError("Failed to fetch");
        return new Response(JSON.stringify(answers[url]), { status: 200 });
    }));
    return () => setEventsLost(false);
});

const open = () => render(<QueryClientProvider client={queryClient}><Gate /></QueryClientProvider>);
const NOTICE = /Keine Verbindung zum Server/;
const askStatus = () => act(async () => { await queryClient.refetchQueries({ queryKey: ["status"] }); });

describe("a server that does not answer", () => {
    it("leaves the app and what is typed in place, says so, and takes the notice back", async () => {
        const user = userEvent.setup();
        open();
        await user.type(await screen.findByLabelText("Name"), "Erika Muster");
        reachable = false;
        await askStatus();
        expect(await screen.findByText(NOTICE)).toBeTruthy();
        expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Erika Muster");
        expect(screen.queryByText("Server nicht erreichbar")).toBeNull();
        reachable = true;
        await user.click(screen.getByRole("button", { name: "Erneut versuchen" }));
        await waitFor(() => expect(screen.queryByText(NOTICE)).toBeNull());
        expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Erika Muster");
    });

    it("says so when the events are missing", async () => {
        open();
        await screen.findByLabelText("Name");
        expect(screen.queryByText(NOTICE)).toBeNull();
        act(() => setEventsLost(true));
        expect(screen.getByText(NOTICE)).toBeTruthy();
        act(() => setEventsLost(false));
        expect(screen.queryByText(NOTICE)).toBeNull();
    });

    it("fills the page when it never answered", async () => {
        reachable = false;
        open();
        expect(await screen.findByText("Server nicht erreichbar", {}, { timeout: 4000 })).toBeTruthy();
        expect(screen.queryByText(NOTICE)).toBeNull();
    });
});

describe("a window that reloads while the server is locked", () => {
    beforeEach(() => {
        queryClient.clear();
        answers["/api/status"] = { state: "locked", version: "1", webTheme: "system", webBuild: null, passkeys: false, passwordAllowed: true, lockedAs: { name: "Anna" } };
        return () => queryClient.clear();
    });

    it("still says who is signed in and asks only for the password", async () => {
        open();
        expect(await screen.findByText("Anna")).toBeTruthy();
        expect(screen.getByText("MBM ist gesperrt")).toBeTruthy();
        expect(screen.getByLabelText("Passwort")).toBeTruthy();
        expect(screen.queryByLabelText("Name")).toBeNull();
    });

    it("asks for the name when the server does not know the session", async () => {
        delete (answers["/api/status"] as { lockedAs?: unknown }).lockedAs;
        open();
        expect(await screen.findByLabelText("Name")).toBeTruthy();
        expect(screen.queryByText(/Angemeldet als/)).toBeNull();
    });

    it("asks for the name after 'Anderer Benutzer', although the server still names the old one", async () => {
        const user = userEvent.setup();
        open();
        await user.click(await screen.findByRole("button", { name: "Anderer Benutzer" }));
        expect(await screen.findByLabelText("Name")).toBeTruthy();
        await askStatus();
        expect(screen.getByLabelText("Name")).toBeTruthy();
        expect(screen.queryByText(/Angemeldet als/)).toBeNull();
    });
});
