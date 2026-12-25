// Passkeys in the browser: signing in with one, the login screen from outside
// (no password there), and the own passkeys in the profile. navigator.credentials is a stand-in.

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Me, Passkey, StatusResponse as Status } from "@mbm/shared";
import { failure, fakeApi } from "../testing/fakeApi";
import { startData } from "../testing/fixtures";
import { renderApp } from "../testing/renderApp";

const me: Me = { id: 1, name: "Testperson", role: "admin", deviceId: 1, sessionLocked: false, sessionIdleMinutes: 0 };
const bytes = (n: number, v = 1) => new Uint8Array(n).fill(v);
const status = (over: Partial<Status>): Status => ({ ...(startData().status as Status), ...over });

/** A device with one passkey; `prf: false` stands for a browser or authenticator without the PRF extension. */
function stubWebAuthn({ prf = true } = {}) {
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("PublicKeyCredential", class {});
    const get = vi.fn(async () => ({
        id: "cred-1",
        rawId: bytes(4),
        type: "public-key",
        authenticatorAttachment: "platform",
        response: { clientDataJSON: bytes(8), authenticatorData: bytes(37), signature: bytes(70), userHandle: null },
        getClientExtensionResults: () => (prf ? { prf: { results: { first: bytes(32, 7) } } } : {}),
    }));
    const create = vi.fn(async () => ({
        id: "cred-1",
        rawId: bytes(4),
        type: "public-key",
        authenticatorAttachment: "platform",
        response: { clientDataJSON: bytes(8), attestationObject: bytes(64), getTransports: () => ["internal"] },
        getClientExtensionResults: () => ({ prf: { enabled: prf } }),
    }));
    Object.defineProperty(navigator, "credentials", { value: { get, create }, configurable: true });
    return { get, create };
}

afterEach(() => {
    Reflect.deleteProperty(navigator, "credentials");
});

const passkey = (over: Partial<Passkey> & Pick<Passkey, "id" | "name">): Passkey => ({ createdAt: "2026-12-19T10:00:00.000Z", lastUsedAt: null, userKey: true, ...over });

describe("signing in with a passkey", () => {
    it("asks the device with the PRF input and signs in without a code", async () => {
        const device = stubWebAuthn();
        const api = fakeApi({
            status: status({ passkeys: true }),
            me: failure(401, "unauthorized", "Nicht angemeldet"),
            passkeyLoginOptions: { challenge: "AAAA", rpId: "mbm.test", prfSalt: "BBBB", timeout: 60000 },
            passkeyLogin: () => {
                api.set({ me });
                return { status: "ok", user: me };
            },
            activity: [],
        });
        await renderApp("/settings?tab=activity");
        await userEvent.click(await screen.findByRole("button", { name: "Mit Passkey anmelden" }));

        await waitFor(() => expect(api.callsOf("passkeyLogin")).toHaveLength(1));
        const opts = device.get.mock.calls[0] as unknown as [CredentialRequestOptions];
        expect(opts[0].publicKey).toMatchObject({ rpId: "mbm.test", userVerification: "required" });
        expect((opts[0].publicKey!.extensions as { prf: { eval: { first: Uint8Array } } }).prf.eval.first).toHaveLength(3);
        const body = api.callsOf("passkeyLogin")[0]!.body as { prf: string; client: string; assertion: { id: string; clientExtensionResults: object } };
        expect(body).toMatchObject({ client: "web", assertion: { id: "cred-1", clientExtensionResults: {} } });
        expect(body.prf).toHaveLength(43);
        expect(await screen.findByRole("heading", { name: "Protokoll" })).toBeTruthy();
    });

    it("says so when the passkey brings no PRF output, and sends nothing", async () => {
        stubWebAuthn({ prf: false });
        const api = fakeApi({
            status: status({ passkeys: true }),
            me: failure(401, "unauthorized", "Nicht angemeldet"),
            passkeyLoginOptions: { challenge: "AAAA", rpId: "mbm.test", prfSalt: "BBBB", timeout: 60000 },
        });
        await renderApp("/");
        await userEvent.click(await screen.findByRole("button", { name: "Mit Passkey anmelden" }));
        expect(await screen.findByText(/keine PRF-Erweiterung\).*Wähle einen Passkey, der unter Einstellungen/)).toBeTruthy();
        expect(api.callsOf("passkeyLogin")).toHaveLength(0);
    });

    it("from outside shows no password field and no way back with the recovery key", async () => {
        stubWebAuthn();
        fakeApi({ status: status({ passkeys: true, passwordAllowed: false }), me: failure(401, "unauthorized", "Nicht angemeldet") });
        await renderApp("/");
        expect(await screen.findByRole("button", { name: "Mit Passkey anmelden" })).toBeTruthy();
        expect(screen.getByText("Von außerhalb meldest du dich mit einem Passkey an.")).toBeTruthy();
        expect(screen.queryByLabelText("Passwort")).toBeNull();
        expect(screen.queryByRole("button", { name: /Zugang wiederherstellen/ })).toBeNull();
    });

    it("offers no passkey button while nobody has one", async () => {
        stubWebAuthn();
        fakeApi({ status: status({ passkeys: false }), me: failure(401, "unauthorized", "Nicht angemeldet") });
        await renderApp("/");
        expect(await screen.findByLabelText("Passwort")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Mit Passkey/ })).toBeNull();
    });
});

describe("the own passkeys in the profile", () => {
    it("adds one after password and code, with the device asked twice", async () => {
        const device = stubWebAuthn();
        const api = fakeApi({
            listPasskeys: [],
            listDevices: [],
            passkeyRegisterOptions: {
                challenge: "AAAA",
                proveChallenge: "CCCC",
                rp: { id: "mbm.test", name: "My Banking Manager" },
                user: { id: "DDDD", name: "Testperson", displayName: "Testperson" },
                prfSalt: "BBBB",
                excludeCredentials: [],
                timeout: 60000,
            },
            addPasskey: (req) => {
                const p = passkey({ id: 4, name: (req.body as { name: string }).name });
                api.set({ listPasskeys: [p] });
                return p;
            },
        });
        await renderApp("/settings?tab=profile");
        await userEvent.click(await screen.findByRole("button", { name: "Passkey hinzufügen" }));
        const dialog = await screen.findByRole("dialog");
        const name = within(dialog).getByLabelText("Name");
        await userEvent.clear(name);
        await userEvent.type(name, "Telefon");
        await userEvent.type(within(dialog).getByLabelText("Dein Passwort"), "geheim");
        await userEvent.type(within(dialog).getByLabelText("Dein Code aus der Authenticator-App"), "123456");
        await userEvent.click(within(dialog).getByRole("button", { name: "Passkey anlegen" }));

        await waitFor(() => expect(api.callsOf("addPasskey")).toHaveLength(1));
        expect(api.callsOf("passkeyRegisterOptions")[0]!.body).toEqual({ password: "geheim", code: "123456" });
        expect(device.create).toHaveBeenCalledTimes(1);
        // The sign-in right after it may only use the new passkey
        const prove = (device.get.mock.calls[0] as unknown as [CredentialRequestOptions])[0].publicKey!;
        expect(prove.allowCredentials).toHaveLength(1);
        const body = api.callsOf("addPasskey")[0]!.body as { name: string; prf: string; registration: { id: string } };
        expect(body.name).toBe("Telefon");
        expect(body.registration.id).toBe("cred-1");
        expect(body.prf).toHaveLength(43);
        expect(await screen.findByText("Telefon")).toBeTruthy();
    });

    it("stops before the server when the device has no PRF", async () => {
        stubWebAuthn({ prf: false });
        const api = fakeApi({
            listPasskeys: [],
            listDevices: [],
            passkeyRegisterOptions: {
                challenge: "AAAA",
                proveChallenge: "CCCC",
                rp: { id: "mbm.test", name: "My Banking Manager" },
                user: { id: "DDDD", name: "Testperson", displayName: "Testperson" },
                prfSalt: "BBBB",
                excludeCredentials: [],
                timeout: 60000,
            },
        });
        await renderApp("/settings?tab=profile");
        await userEvent.click(await screen.findByRole("button", { name: "Passkey hinzufügen" }));
        const dialog = await screen.findByRole("dialog");
        await userEvent.type(within(dialog).getByLabelText("Dein Passwort"), "geheim");
        await userEvent.type(within(dialog).getByLabelText("Dein Code aus der Authenticator-App"), "123456");
        await userEvent.click(within(dialog).getByRole("button", { name: "Passkey anlegen" }));
        expect(await within(dialog).findByText(/keine PRF-Erweiterung\).*Sicherheitsschlüssel an\..*Lösche ihn dort/)).toBeTruthy();
        expect(api.callsOf("addPasskey")).toHaveLength(0);
    });

    it("lists, renames and removes", async () => {
        stubWebAuthn();
        const api = fakeApi({
            listPasskeys: [passkey({ id: 4, name: "Telefon", lastUsedAt: "2026-12-19T11:00:00.000Z" }), passkey({ id: 5, name: "Schlüssel", userKey: false })],
            listDevices: [],
            renamePasskey: (req) => passkey({ id: 4, name: (req.body as { name: string }).name }),
            deletePasskey: { ok: true },
        });
        await renderApp("/settings?tab=profile");
        expect(await screen.findByText("Telefon")).toBeTruthy();
        expect(screen.getByText(/öffnet die Bankzugänge erst nach einer Anmeldung mit Passwort/)).toBeTruthy();

        await userEvent.click(screen.getByRole("button", { name: "Telefon umbenennen" }));
        const rename = await screen.findByRole("dialog");
        const input = within(rename).getByLabelText("Name");
        await userEvent.clear(input);
        await userEvent.type(input, "iPhone");
        await userEvent.click(within(rename).getByRole("button", { name: "Umbenennen" }));
        await waitFor(() => expect(api.callsOf("renamePasskey")[0]).toMatchObject({ params: { id: "4" }, body: { name: "iPhone" } }));

        await userEvent.click(screen.getByRole("button", { name: "Schlüssel entfernen" }));
        await userEvent.click(await screen.findByRole("button", { name: "Entfernen" }));
        expect(screen.queryByText(/letzter Passkey/)).toBeNull();
        await waitFor(() => expect(api.callsOf("deletePasskey")[0]).toMatchObject({ params: { id: "5" } }));
    });

    it.each([
        [false, /letzter Passkey\. Danach meldest du dich wieder mit Passwort und Code an\./],
        [true, /letzter Passkey\. Außerhalb des Heimnetzes kannst du dich danach nicht mehr anmelden\./],
    ])("warns before the last one goes (password limited to networks: %s)", async (restricted, text) => {
        stubWebAuthn();
        fakeApi({ listPasskeys: [passkey({ id: 4, name: "Telefon" })], listDevices: [], connection: { restricted, internal: true, address: "192.0.2.1" } });
        await renderApp("/settings?tab=profile");
        await userEvent.click(await screen.findByRole("button", { name: "Telefon entfernen" }));
        expect(await screen.findByText(text)).toBeTruthy();
    });
});
