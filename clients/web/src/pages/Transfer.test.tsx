// The transfer form as it behaves today: checks at the fields, the check step, and sending with
// one request ID per form, also after a password prompt or a failure. Rebuilding
// the form must keep all of it.

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeApi, failure, type Handlers } from "../testing/fakeApi";
import { DEFAULT_SETTINGS, type Transfer, type TransferFilter } from "@mbm/shared";
import { account, group, transfer, transferAccount } from "../testing/fixtures";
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

    it("asks for the PIN at the check, not in the form, and sends only with it", async () => {
        const api = fakeApi({
            listAccounts: [account({ id: 1, name: "Girokonto", connectionId: 1 })],
            transferAccounts: [transferAccount({ id: 1, name: "Girokonto", pinRequired: true })],
            listPayees: { payees: [], suggestions: [] },
            searchBanks: [],
            createTransfer: () => transfer({ id: 7, accountId: 1 }),
            getTransfer: (req) => transfer({ id: Number(req.params.id), accountId: 1 }),
        });
        const { user, form } = await fillForm();
        expect(within(form).queryByLabelText("PIN")).toBeNull();
        const review = await toReview(user);
        await user.click(within(review).getByRole("button", { name: "An die Bank senden" }));
        expect(within(review).getByLabelText("PIN").getAttribute("aria-invalid")).toBe("true");
        expect(sent(api)).toEqual([]);
        await user.type(within(review).getByLabelText("PIN"), "12345{Enter}");
        await waitFor(() => expect(sent(api)).toHaveLength(1));
        expect(api.callsOf("createTransfer")[0]!.body).toMatchObject({ pin: "12345", amount: 2500 });
    });

    it("starts from the account picked on the page and offers the others in the form", async () => {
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
        const from = within(form).getByRole("radiogroup", { name: "Von Konto" });
        expect(within(from).getByRole("radio", { name: /Tagesgeld/ }).getAttribute("aria-checked")).toBe("true");
        expect(within(from).getByRole("radio", { name: /Girokonto/ }).getAttribute("aria-checked")).toBe("false");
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
        const from = within(form).getByRole("radiogroup", { name: "Von Konto" });
        expect(within(from).getByRole("radio", { name: /Tagesgeld/ }).getAttribute("aria-checked")).toBe("true");
    });
});

describe("a rebooking", () => {
    const TAGESGELD_IBAN = "DE89370400440532013000";
    function rebookServer(owner: string | null) {
        return fakeApi({
            listAccounts: [
                account({ id: 1, name: "Girokonto", connectionId: 1, iban: "DE02120300000000202051", owner }),
                account({ id: 4, name: "PayPal", connectionId: 2 }),
                account({ id: 2, name: "Tagesgeld", connectionId: 1, iban: TAGESGELD_IBAN, owner }),
                account({ id: 3, name: "Bargeld", iban: TAGESGELD_IBAN }),
                account({ id: 5, name: "Sparbuch", connectionId: 1, iban: "DE02120300000000202051", position: 0 }),
            ],
            transferAccounts: [GIRO],
            listPayees: { payees: [{ id: 1, name: "Erika Gespeichert", iban: TAGESGELD_IBAN, bic: null, lastUsedAt: null }], suggestions: [] },
            searchBanks: [],
            createTransfer: () => transfer({ id: 7, accountId: 1 }),
            getTransfer: (req) => transfer({ id: Number(req.params.id), accountId: 1 }),
        });
    }

    async function openForm() {
        await renderApp("/transfer");
        const user = userEvent.setup();
        await user.click(within(await screen.findByRole("region", { name: "Neue Überweisung von" })).getAllByRole("button")[0]!);
        const form = await screen.findByRole("form", { name: "Überweisung erfassen" });
        return { user, form, to: within(form).getByRole("radiogroup", { name: "An Konto" }) };
    }

    it("offers the other bank accounts with an IBAN beside a transfer to anyone, which is the default", async () => {
        rebookServer("Erika Beispiel");
        const { to } = await openForm();
        const radios = within(to).getAllByRole("radio");
        // In the order of the sidebar (by position), not as the server lists them
        expect(radios.map((r) => r.textContent?.match(/^(Überweisung|Sparbuch|Tagesgeld)/)?.[1])).toEqual(["Überweisung", "Sparbuch", "Tagesgeld"]);
        expect(radios[0]!.getAttribute("aria-checked")).toBe("true");
        expect(within(to).queryByRole("radio", { name: /PayPal|Bargeld|Girokonto/ })).toBeNull();
    });

    it("lists more than four targets with their full path, which the search finds by group as well", async () => {
        fakeApi({
            listAccounts: [
                account({ id: 1, name: "Girokonto", connectionId: 1 }),
                ...["Tagesgeld", "Urlaub", "Auto", "Sparbuch"].map((name, i) => account({ id: i + 2, name, connectionId: 1, iban: TAGESGELD_IBAN, position: i, groupId: i === 0 ? 2 : null })),
            ],
            listGroups: [group({ id: 1, name: "Privat" }), group({ id: 2, name: "Sparen", parentId: 1 })],
            transferAccounts: [GIRO],
            listPayees: { payees: [], suggestions: [] },
            searchBanks: [],
        });
        await renderApp("/transfer");
        const user = userEvent.setup();
        await user.click(within(await screen.findByRole("region", { name: "Neue Überweisung von" })).getAllByRole("button")[0]!);
        const form = await screen.findByRole("form", { name: "Überweisung erfassen" });
        await user.click(within(form).getByRole("button", { name: /^An Konto/ }));
        expect(await screen.findByText("Privat › Sparen › Tagesgeld")).toBeTruthy();
        expect(screen.getByRole("option", { name: /^Urlaub/ })).toBeTruthy();
        await user.type(screen.getByPlaceholderText("Konto suchen …"), "privat");
        expect(screen.getAllByRole("option")).toHaveLength(1);
        await user.click(screen.getByRole("option"));
        expect(await screen.findByRole("form", { name: "Umbuchung erfassen" })).toBeTruthy();
    });

    it("sends to the account picked, its holder as the payee", async () => {
        const api = rebookServer("Erika Beispiel");
        const { user, form, to } = await openForm();
        await user.click(within(to).getByRole("radio", { name: /Tagesgeld/ }));
        const rebook = await screen.findByRole("form", { name: "Umbuchung erfassen" });
        expect(rebook).toBe(form);
        expect(within(form).queryByLabelText("IBAN")).toBeNull();
        expect((within(form).getByLabelText("Empfänger") as HTMLInputElement).value).toBe("Erika Beispiel");
        await user.type(within(form).getByLabelText("Betrag"), "100");
        await user.click(within(form).getByRole("button", { name: "Weiter zur Prüfung" }));
        const review = await screen.findByRole("region", { name: "Umbuchung prüfen" });
        expect(within(review).getByRole("heading", { name: "Tagesgeld" })).toBeTruthy();
        expect(within(review).getByText("Umbuchung an")).toBeTruthy();
        await user.click(within(review).getByRole("button", { name: "An die Bank senden" }));
        await waitFor(() => expect(sent(api)).toHaveLength(1));
        expect(api.callsOf("createTransfer")[0]!.body).toMatchObject({ accountId: 1, amount: 10000, payeeName: "Erika Beispiel", payeeIban: TAGESGELD_IBAN });
    });

    it("takes the name last used for the IBAN when the bank reports no holder, and goes back to a transfer to anyone", async () => {
        rebookServer(null);
        const { user, form, to } = await openForm();
        await user.click(within(to).getByRole("radio", { name: /Tagesgeld/ }));
        expect((within(form).getByLabelText("Empfänger") as HTMLInputElement).value).toBe("Erika Gespeichert");
        await user.click(within(to).getByRole("radio", { name: /^Überweisung/ }));
        expect((within(form).getByLabelText("Empfänger") as HTMLInputElement).value).toBe("");
        expect(within(form).getByLabelText("IBAN")).toBeTruthy();
    });

    it("is not offered without another bank account", async () => {
        server(() => transfer({ id: 7, accountId: 1 }));
        await renderApp("/transfer");
        const user = userEvent.setup();
        await user.click(within(await screen.findByRole("region", { name: "Neue Überweisung von" })).getAllByRole("button")[0]!);
        const form = await screen.findByRole("form", { name: "Überweisung erfassen" });
        expect(within(form).queryByRole("radiogroup", { name: "An Konto" })).toBeNull();
    });
});

describe("the search of the history", () => {
    const field = () => screen.findByRole("combobox", { name: "Überweisungen durchsuchen" });
    const history = () => screen.getByRole("region", { name: "Verlauf" });

    function historyServer() {
        const all = Array.from({ length: 30 }, (_, i) => transfer({ id: 30 - i, accountId: 1, payeeName: i === 29 ? "Alte Miete" : `Person ${i}`, amount: 1000 + i, status: i === 3 ? "rejected" : "executed" }));
        return fakeApi({
            listAccounts: [account({ id: 1, name: "Girokonto", connectionId: 1 })],
            transferAccounts: [GIRO],
            listTransfers: (req) => {
                const offset = Number(req.query.get("offset") ?? 0);
                return all.slice(offset, offset + Number(req.query.get("limit")));
            },
        });
    }

    it("finds a transfer that was not loaded yet, and shows all again once cleared", async () => {
        historyServer();
        await renderApp("/transfer");
        const user = userEvent.setup();
        const input = await field();
        expect(within(history()).queryByText("Alte Miete")).toBeNull();
        await user.type(input, "miete");
        expect(await within(history()).findByText("Alte Miete")).toBeTruthy();
        expect(within(history()).queryByText("Person 0")).toBeNull();
        await user.keyboard("{Escape}");
        expect(await within(history()).findByText("Person 0")).toBeTruthy();
    });

    it("finds by state and amount and says when nothing fits", async () => {
        historyServer();
        await renderApp("/transfer");
        const user = userEvent.setup();
        const input = await field();
        await user.type(input, "abgelehnt =10,03");
        await waitFor(() => expect(within(history()).queryByText("Person 0")).toBeNull());
        expect(within(history()).getByText("Person 3")).toBeTruthy();
        await user.clear(input);
        await user.type(input, "gibtesnicht");
        expect(await within(history()).findByText("Keine Treffer")).toBeTruthy();
    });

    it("refuses what only bookings have", async () => {
        historyServer();
        await renderApp("/transfer");
        await userEvent.setup().type(await field(), "kat:Haushalt");
        expect(await screen.findByText(/kategorie: geht bei Überweisungen nicht/)).toBeTruthy();
    });

    /** Two accounts; the transfers of today and of a day long ago. */
    async function openFiltered(saved?: TransferFilter) {
        const api = fakeApi({
            ...(saved && { profile: { settings: { ...DEFAULT_SETTINGS, transferFilter: saved }, cards: [] } }),
            setSetting: { ok: true },
            listAccounts: [account({ id: 1, name: "Girokonto", connectionId: 1 }), account({ id: 2, name: "Tagesgeld", connectionId: 1 })],
            transferAccounts: [GIRO],
            listTransfers: [
                transfer({ id: 3, accountId: 1, payeeName: "Heute Giro", createdAt: new Date().toISOString() }),
                transfer({ id: 2, accountId: 2, payeeName: "Heute Tagesgeld", createdAt: new Date().toISOString() }),
                transfer({ id: 1, accountId: 1, payeeName: "Früher Giro", createdAt: "2020-03-10T12:00:00.000Z" }),
            ],
        });
        await renderApp("/transfer");
        await field();
        const user = userEvent.setup();
        return { api, user, filters: within(screen.getByRole("group", { name: "Filter" })) };
    }
    const names = () => ["Heute Giro", "Heute Tagesgeld", "Früher Giro"].filter((n) => within(history()).queryByText(n));

    it("filters by account and takes the filter back", async () => {
        const { user, filters } = await openFiltered();
        await user.click(filters.getByRole("button", { name: /Alle Konten/ }));
        await user.click(await screen.findByRole("option", { name: /Tagesgeld/ }));
        await waitFor(() => expect(names()).toEqual(["Heute Tagesgeld"]));
        // The list stays open for the next account
        expect(screen.getByRole("option", { name: /Girokonto/ })).toBeTruthy();
        await user.keyboard("{Escape}");
        await user.click(await screen.findByRole("button", { name: "Kontofilter entfernen" }));
        await waitFor(() => expect(names()).toHaveLength(3));
    });

    it("filters by period, and a date in the search replaces it", async () => {
        const { user, filters } = await openFiltered();
        await user.click(filters.getByRole("button", { name: /Zeitraum/ }));
        await user.click(await screen.findByText("30 Tage"));
        await waitFor(() => expect(names()).toEqual(["Heute Giro", "Heute Tagesgeld"]));
        await user.type(await field(), "datum:3.2020");
        await waitFor(() => expect(names()).toEqual(["Früher Giro"]));
    });

    it("keeps the filters in the profile of the user, and brings them back", async () => {
        const { api, user } = await openFiltered({ scope: "account:1", states: [], range: "30" });
        await waitFor(() => expect(names()).toEqual(["Heute Giro"]));
        await user.click(screen.getByRole("button", { name: "Zeitraumfilter entfernen" }));
        await waitFor(() => expect(names()).toEqual(["Heute Giro", "Früher Giro"]));
        expect(api.callsOf("setSetting").map((c) => [c.params.key, c.body])).toEqual([["transferFilter", { value: { scope: "account:1", states: [], range: "all" } }]]);
    });

    it("filters by several states at once; everything not over yet is one choice", async () => {
        const row = (id: number, payeeName: string, status: Transfer["status"]) => transfer({ id, accountId: 1, payeeName, status, mine: false });
        const api = fakeApi({
            listAccounts: [account({ id: 1, name: "Girokonto", connectionId: 1 })],
            transferAccounts: [GIRO],
            setSetting: { ok: true },
            listTransfers: [row(4, "Wartet", "awaiting_tan"), row(3, "Gesendet", "submitting"), row(2, "Fertig", "executed"), row(1, "Nein", "rejected")],
        });
        await renderApp("/transfer");
        await field();
        const user = userEvent.setup();
        const seen = () => ["Wartet", "Gesendet", "Fertig", "Nein"].filter((n) => within(history()).queryByText(n));
        const button = () => within(screen.getByRole("group", { name: "Filter", hidden: true })).getByRole("button", { name: /^Status: /, hidden: true });
        const toggle = async (label: string) => user.click(await screen.findByRole("menuitemcheckbox", { name: label }));
        await user.click(button());
        await toggle("Läuft noch");
        await waitFor(() => expect(seen()).toEqual(["Wartet", "Gesendet"]));
        // The menu stays open for the next one
        await toggle("Abgelehnt");
        await waitFor(() => expect(seen()).toEqual(["Wartet", "Gesendet", "Nein"]));
        expect(button().textContent).toBe("2 Status");
        expect(api.callsOf("setSetting").at(-1)!.body).toEqual({ value: { scope: "all", states: ["running", "rejected"], range: "all" } });
        await toggle("Läuft noch");
        await waitFor(() => expect(seen()).toEqual(["Nein"]));
        await user.keyboard("{Escape}");
        await user.click(screen.getByRole("button", { name: "Statusfilter entfernen" }));
        await waitFor(() => expect(seen()).toHaveLength(4));
    });

    it("ignores a saved account that is gone", async () => {
        await openFiltered({ scope: "account:99", states: [], range: "all" });
        await waitFor(() => expect(names()).toHaveLength(3));
        expect(screen.queryByRole("button", { name: "Kontofilter entfernen" })).toBeNull();
    });
});

describe("the filter of the accounts to send from", () => {
    async function open(transferFrom: string) {
        const api = fakeApi({
            profile: { settings: { ...DEFAULT_SETTINGS, transferFrom }, cards: [] },
            setSetting: { ok: true },
            listAccounts: [account({ id: 1, name: "Girokonto", connectionId: 1 }), account({ id: 2, name: "Tagesgeld", connectionId: 1 }), account({ id: 3, name: "Bargeld" })],
            transferAccounts: [GIRO, transferAccount({ id: 2, name: "Tagesgeld" })],
        });
        await renderApp("/transfer");
        const start = within(await screen.findByRole("region", { name: "Neue Überweisung von" }));
        const shown = () => ["Girokonto", "Tagesgeld"].filter((n) => start.queryByRole("button", { name: new RegExp(`^${n}.`) }));
        return { api, start, shown, user: userEvent.setup() };
    }

    it("offers only accounts that can send, and keeps the choice in the profile", async () => {
        const { api, start, shown, user } = await open("all");
        await waitFor(() => expect(shown()).toEqual(["Girokonto", "Tagesgeld"]));
        await user.click(start.getByRole("button", { name: /Alle Konten/ }));
        expect(await screen.findByRole("option", { name: /Girokonto/ })).toBeTruthy();
        expect(screen.queryByRole("option", { name: /Bargeld/ })).toBeNull();
        await user.click(screen.getByRole("option", { name: /Tagesgeld/ }));
        await waitFor(() => expect(api.callsOf("setSetting").map((c) => [c.params.key, c.body])).toEqual([["transferFrom", { value: "account:2" }]]));
        await user.keyboard("{Escape}");
        expect(start.queryByText("Girokonto")).toBeNull();
        await user.click(start.getByRole("button", { name: "Filter der Konten zum Überweisen entfernen" }));
        await waitFor(() => expect(start.getByText("Girokonto")).toBeTruthy());
    });

    it("shows all when the saved account can no longer send", async () => {
        const { start } = await open("account:3");
        expect(await start.findByText("Girokonto")).toBeTruthy();
        expect(start.getByText("Tagesgeld")).toBeTruthy();
    });
});
