// Pairing an app in the profile: the QR code with its time left, then the paired device.

import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Device } from "@mbm/shared";
import { fakeApi } from "../../testing/fakeApi";
import { renderApp } from "../../testing/renderApp";
import { queryClient } from "../../lib/queries";

const device = (over: Partial<Device>): Device => ({ id: 1, userId: 1, name: "Safari auf macOS", kind: "web", createdAt: "2026-12-19T10:00:00.000Z", lastSeenAt: null, current: true, ...over });
// A device of the same name from before must not count as the paired one
const before = [device({}), device({ id: 2, name: "iPhone", kind: "device", current: false })];

afterEach(() => {
    vi.useRealTimers();
});

async function start() {
    const api = fakeApi({ listPasskeys: [], listDevices: before, startPairing: { code: "kopplungscode-1", validSeconds: 300 } });
    await renderApp("/settings?tab=profile");
    await userEvent.type(await screen.findByLabelText("Gerätename"), "iPhone");
    await userEvent.type(screen.getByLabelText("Dein Code aus der Authenticator-App"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "QR-Code erzeugen" }));
    await screen.findByText("kopplungscode-1");
    return api;
}

describe("pairing an app", () => {
    it("shows QR code and time left, and the device once an app used the code", async () => {
        const api = await start();
        expect(api.callsOf("startPairing")[0]!.body).toEqual({ name: "iPhone", code: "123456" });
        expect(screen.getByRole("img", { name: "QR-Code zum Koppeln der iOS-App" })).toBeTruthy();
        expect(screen.getByText(/^(5:00|4:5\d)$/)).toBeTruthy();
        expect(screen.queryByText("„iPhone“ ist gekoppelt.")).toBeNull();

        api.set({ listDevices: [...before, device({ id: 3, name: "iPhone", kind: "device", current: false })] });
        await act(() => queryClient.invalidateQueries({ queryKey: ["devices"] }));
        expect(await screen.findByText("„iPhone“ ist gekoppelt.")).toBeTruthy();
        expect(screen.queryByText("kopplungscode-1")).toBeNull();
    });

    it("takes the code away once it has expired", async () => {
        await start();
        const now = Date.now();
        vi.spyOn(Date, "now").mockReturnValue(now + 300_000);
        await waitFor(() => expect(screen.getByText("Der Code ist abgelaufen.")).toBeTruthy(), { timeout: 3000 });
        expect(screen.queryByText("kopplungscode-1")).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Neuen Code erzeugen" }));
        expect(screen.getByLabelText("Gerätename")).toBeTruthy();
    });
});
