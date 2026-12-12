// The transfer form as it behaves today: checks at the fields, the check step, and sending with
// one request ID per form, also after a password prompt or a failure. Phase E of
// plans/web-client-architektur.md must keep all of it.

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeApi, failure, type Handlers } from "../testing/fakeApi";
import { account, transfer, transferAccount } from "../testing/fixtures";
import { renderApp } from "../testing/renderApp";

const GIRO = transferAccount({ id: 1, name: "Girokonto" });

function server(createTransfer: Handlers["createTransfer"]) {
    return fakeApi({
        listAccounts: [account({ id: 1, name: "Girokonto", connectionId: 1 })],
        transferAccounts: [GIRO],
        listPayees: { payees: [], suggestions: [] },
        searchBanks: [],
        createTransfer,
        getTransfer: (req) => transfer({ id: Number(req.params.id), accountId: 1 }),
        confirmPassword: { ok: true },
    });
}

/** Opens the form and fills it with a valid transfer of 25,00 €. */
async function fillForm() {
    await renderApp("/transfer");
    const user = userEvent.setup();
    await user.click(within(await screen.findByRole("region", { name: "Neue Überweisung von" })).getAllByRole("button")[0]!);
    const form = await screen.findByRole("form", { name: "Überweisung erfassen" });
    await user.type(within(form).getByLabelText("Empfänger"), "Erika Beispiel");
    await user.type(within(form).getByLabelText("IBAN"), "DE02120300000000202051");
    await user.type(within(form).getByLabelText("Betrag"), "25");
    await user.type(within(form).getByRole("textbox", { name: "Verwendungszweck" }), "Geschenk");
    return { user, form };
}

async function toReview(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("button", { name: "Weiter zur Prüfung" }));
    return screen.findByRole("region", { name: "Überweisung prüfen" });
}

const sent = (api: ReturnType<typeof server>) => api.callsOf("createTransfer").map((c) => c.body as { requestId: string; amount: number; payeeIban: string; remittance: string });

describe("the transfer form", () => {
    it("shows what is missing at the fields and stays at them", async () => {
        server(() => transfer({ id: 7, accountId: 1 }));
        await renderApp("/transfer");
        const user = userEvent.setup();
        await user.click(within(await screen.findByRole("region", { name: "Neue Überweisung von" })).getAllByRole("button")[0]!);
        await user.click(await screen.findByRole("button", { name: "Weiter zur Prüfung" }));
        const form = screen.getByRole("form", { name: "Überweisung erfassen" });
        expect(within(form).getByLabelText("Empfänger").getAttribute("aria-invalid")).toBe("true");
        expect(within(form).getByLabelText("IBAN").getAttribute("aria-invalid")).toBe("true");
        expect(within(form).getByLabelText("Betrag").getAttribute("aria-invalid")).toBe("true");
        expect(screen.queryByRole("region", { name: "Überweisung prüfen" })).toBeNull();
    });

    it("shows the transfer to check before it goes to the bank", async () => {
        const api = server(() => transfer({ id: 7, accountId: 1 }));
        const { user } = await fillForm();
        const review = await toReview(user);
        expect(within(review).getByText("Erika Beispiel")).toBeTruthy();
        expect(within(review).getByText("DE02 1203 0000 0000 2020 51")).toBeTruthy();
        expect(within(review).getByText("Geschenk")).toBeTruthy();
        expect(sent(api)).toEqual([]);
        await user.click(within(review).getByRole("button", { name: "An die Bank senden" }));
        await waitFor(() => expect(sent(api)).toHaveLength(1));
        expect(sent(api)[0]).toMatchObject({ amount: 2500, payeeIban: "DE02120300000000202051", remittance: "Geschenk" });
    });

    it("sends again with the same request ID after a failure, so the bank gets it once", async () => {
        let first = true;
        const api = server(() => {
            if (!first) return transfer({ id: 7, accountId: 1 });
            first = false;
            return failure(503, "unavailable", "Der Server ist gerade beschäftigt.");
        });
        const { user } = await fillForm();
        const review = await toReview(user);
        await user.click(within(review).getByRole("button", { name: "An die Bank senden" }));
        expect(await screen.findByText("Der Server ist gerade beschäftigt.")).toBeTruthy();
        await user.click(within(review).getByRole("button", { name: "An die Bank senden" }));
        await waitFor(() => expect(sent(api)).toHaveLength(2));
        expect(sent(api)[1]!.requestId).toBe(sent(api)[0]!.requestId);
    });

    it("asks for the password where the server wants it and then sends the same transfer", async () => {
        let asked = false;
        const api = server(() => {
            if (asked) return transfer({ id: 7, accountId: 1 });
            asked = true;
            return failure(403, "confirm_required", "Bitte bestätige dein Passwort.");
        });
        const { user } = await fillForm();
        const review = await toReview(user);
        await user.click(within(review).getByRole("button", { name: "An die Bank senden" }));
        const prompt = await screen.findByRole("dialog", { name: "Passwort bestätigen" });
        await user.type(within(prompt).getByLabelText("Dein Passwort"), "geheim-im-test");
        await user.click(within(prompt).getByRole("button", { name: "Bestätigen" }));
        await waitFor(() => expect(sent(api)).toHaveLength(2));
        expect(api.callsOf("confirmPassword")[0]!.body).toEqual({ password: "geheim-im-test" });
        expect(sent(api)[1]!.requestId).toBe(sent(api)[0]!.requestId);
    });

    it("takes a new request ID once an earlier send of the form arrived with other data", async () => {
        let first = true;
        const api = server(() => {
            if (!first) return transfer({ id: 8, accountId: 1 });
            first = false;
            return failure(409, "request_id_conflict", "Diese Überweisung wurde schon mit anderen Angaben gesendet.");
        });
        const { user } = await fillForm();
        const review = await toReview(user);
        await user.click(within(review).getByRole("button", { name: "An die Bank senden" }));
        expect(await screen.findByText("Diese Überweisung wurde schon mit anderen Angaben gesendet.")).toBeTruthy();
        await user.click(within(review).getByRole("button", { name: "An die Bank senden" }));
        await waitFor(() => expect(sent(api)).toHaveLength(2));
        expect(sent(api)[1]!.requestId).not.toBe(sent(api)[0]!.requestId);
    });

    it("takes the account picked on the page and offers no other in the form", async () => {
        fakeApi({
            listAccounts: [account({ id: 1, name: "Girokonto", connectionId: 1 }), account({ id: 2, name: "Tagesgeld", connectionId: 1 })],
            transferAccounts: [GIRO, transferAccount({ id: 2, name: "Tagesgeld" })],
            listPayees: { payees: [{ id: 1, name: "Erika Beispiel", iban: "DE02120300000000202051", bic: null, lastUsedAt: "2026-12-01T10:00:00Z" }], suggestions: [] },
            searchBanks: [],
        });
        await renderApp("/transfer");
        const user = userEvent.setup();
        expect(await screen.findByRole("heading", { level: 1, name: "Überweisung" })).toBeTruthy();
        const start = await screen.findByRole("region", { name: "Neue Überweisung von" });
        await user.click(within(start).getByRole("button", { name: /Tagesgeld/ }));
        const form = await screen.findByRole("form", { name: "Überweisung erfassen" });
        expect(within(form).getByText("Tagesgeld")).toBeTruthy();
        expect(within(form).queryByRole("radiogroup")).toBeNull();
        expect(within(form).queryByText("Zuletzt")).toBeNull();
    });

    it("takes the account of the bookings shown when sending from their head", async () => {
        fakeApi({
            listAccounts: [account({ id: 1, name: "Girokonto", connectionId: 1 }), account({ id: 2, name: "Tagesgeld", connectionId: 1 })],
            transferAccounts: [GIRO, transferAccount({ id: 2, name: "Tagesgeld" })],
            listTransactions: { items: [], total: 0, count: 0, truncated: false },
            series: { points: [] },
            payees: [],
            listRules: [],
            fundingSummary: [],
            listTransfers: [],
            listPayees: { payees: [], suggestions: [] },
            searchBanks: [],
        });
        await renderApp("/transactions?scope=account:2");
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: "Überweisen" }));
        const form = await screen.findByRole("form", { name: "Überweisung erfassen" });
        expect(within(form).getByText("Tagesgeld")).toBeTruthy();
        expect(within(form).queryByRole("radiogroup")).toBeNull();
    });
});
