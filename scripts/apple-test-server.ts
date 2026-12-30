// A real MBM server for the apps (plans/ios-app.md), on a fresh temporary data directory with
// invented data: user Anna, an offline account with three bookings, two accounts of an invented bank
// (apple-fake-bank.ts, also how its transfers go), paired devices. Never the files of a running
// installation, never a bank.
//
//   npm run test:apple                      swift test in clients/apple/Packages/MBMKit against it, then it ends
//   npm run dev:apple-server [-- --port N]  keeps running for the simulator; prints the pairing links

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { PAIR_URI_PREFIX, pairUri } from "@mbm/shared";
import { type apiFor, confirmCode, createTestApp, pairDevice, setUpSignedIn, signInCreatedUser } from "../server/src/testing/testApp.js";
import { GIRO_IBAN, SAVINGS_IBAN, startFakeBank } from "./apple-fake-bank.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PASSWORD = "sehr-geheimes-passwort";
const args = process.argv.slice(2);
const run = args.includes("--run");
const portArg = args.indexOf("--port");
const port = portArg >= 0 ? Number(args[portArg + 1]) : run ? 0 : 3041;

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const bank = await startFakeBank({ approvalPolls: run ? 3 : 8, orders: !run });
const t = await createTestApp({ connectors: { fints: { socket: bank.socket } }, bankPollMs: run ? 50 : 1000 });
const { api, secret } = await setUpSignedIn(t, "Anna", PASSWORD, { defaultCategories: true, defaultAccountGroups: true });

const must = async <T>(what: string, call: Promise<{ status: number; body: T }>): Promise<T> => {
    const res = await call;
    if (res.status !== 200) throw new Error(`${what}: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
};

const cash = await must("account", api<{ id: number }>("POST", "/api/accounts", { name: "Bargeld", openingBalance: 10_000 }));
for (const booking of [
    { bookingDate: day(-2), amount: -1_250, counterpartyName: "Bäckerei Beispiel", remittance: "Brötchen" },
    { bookingDate: day(-10), amount: -4_200, counterpartyName: "Supermarkt Muster", remittance: "Einkauf" },
    { bookingDate: day(-20), amount: 2_000, counterpartyName: "Taschengeld", remittance: "" },
]) {
    await must("booking", api("POST", `/api/accounts/${cash.id}/transactions`, booking));
}
if (!run) await addShowcase();
await addBank();
if (run) await addOwnTrees();
// Its session has never entered a password: the server asks for it before a transfer
const freshToken = await pairDevice(t, api, secret, "iPhone (ohne Passwort)");
const token = await pairDevice(t, api, secret, "iPhone (Test)");

/** A pairing code for one more device: five minutes, one use. */
const pairingCode = async () => (await must("pairing", api<{ code: string }>("POST", "/api/pairing", { name: "iPhone (Kopplung)", code: confirmCode(t, secret) }))).code;

/** The access to the invented bank with its two accounts; in the simulator with their balances. */
async function addBank() {
    const { id } = await must("connection", api<{ id: number }>("POST", "/api/bank-connections", { blz: "12345678", fintsUrl: "https://bank.example.invalid/fints" }));
    await must("login", api("PUT", `/api/bank-connections/${id}/login`, { loginName: "anna", pin: "1234", savePin: true }));
    await must("tan method", api("PUT", `/api/bank-connections/${id}/login/tan-method`, { tanMethod: "923" }));
    await must("offered accounts", api("POST", `/api/bank-connections/${id}/login/accounts`));
    await must("accounts", api("POST", `/api/bank-connections/${id}/accounts`, { accounts: [GIRO_IBAN, SAVINGS_IBAN].map((externalId) => ({ externalId })) }));
    if (!run) await must("fetch", api("POST", "/api/sync", {}));
}

/**
 * For the Swift tests: Anna and Ben, both administrators, each call the savings account differently and
 * keep it in a group of their own. The app of Anna must show hers and nothing of Ben's.
 */
async function addOwnTrees() {
    const id = (await must("accounts", api<{ id: number; accountName: string }[]>("GET", "/api/accounts"))).find((a) => a.accountName === "Tagesgeld")!.id;
    const arrange = async (user: ReturnType<typeof apiFor>, group: string, name: string) => {
        const { id: parentId } = await must("group", user<{ id: number }>("POST", "/api/account-groups", { name: group }));
        await must("move", user("POST", "/api/account-tree/move", { kind: "account", id, parentId, index: 0 }));
        await must("view", user("PATCH", `/api/accounts/${id}/view`, { name, color: "red" }));
    };
    await must("user", api("POST", "/api/users", { name: "Ben", password: "bens-langes-passwort", role: "admin", code: confirmCode(t, secret) }));
    await arrange(api, "Annas Gruppe", "Notgroschen");
    await arrange((await signInCreatedUser(t, "Ben", "bens-langes-passwort")).api, "Bens Gruppe", "Bens Sparkonto");
}

/**
 * For the simulator only (the Swift tests count on the three bookings above): two more offline
 * accounts in the default groups, more bookings, and categories, so the screens look as in use.
 */
async function addShowcase() {
    const groups = await must("groups", api<{ id: number; name: string }[]>("GET", "/api/account-groups"));
    const group = (name: string) => groups.find((g) => g.name === name)?.id ?? null;
    const { items: categories } = await must("categories", api<{ items: { id: number; name: string }[] }>("GET", "/api/categories"));
    const category = (name: string) => categories.find((c) => c.name === name)?.id ?? null;
    const add = async (accountId: number, booking: Record<string, unknown>, categoryName?: string) => {
        const tx = await must("booking", api<{ id: number }>("POST", `/api/accounts/${accountId}/transactions`, booking));
        const categoryId = categoryName ? category(categoryName) : null;
        if (categoryId !== null) await must("category", api("PUT", "/api/transactions/category", { ids: [tx.id], categoryId }));
    };
    const household = await must(
        "account",
        api<{ id: number }>("POST", "/api/accounts", { name: "Haushaltskasse", icon: "wallet", color: "blue", groupId: group("Alltag"), openingBalance: 40_000 }),
    );
    const savings = await must(
        "account",
        api<{ id: number }>("POST", "/api/accounts", { name: "Spardose", icon: "piggy-bank", color: "violet", groupId: group("Rücklagen"), openingBalance: 125_000 }),
    );
    await add(household.id, { bookingDate: day(0), amount: -2_380, counterpartyName: "Wochenmarkt", remittance: "Obst und Gemüse" }, "Supermarkt");
    await add(household.id, { bookingDate: day(-1), amount: -6_490, counterpartyName: "Tankstelle Beispiel", remittance: "Tanken" }, "Tanken");
    await add(household.id, { bookingDate: day(-3), amount: -899, counterpartyName: "Streamingdienst", remittance: "Monatsabo" }, "Streaming & Musik");
    await add(household.id, { bookingDate: day(-5), amount: 30_000, counterpartyName: "Haushaltsgeld", remittance: "Dezember" }, "Haushaltsbeitrag");
    await add(savings.id, { bookingDate: day(-4), amount: 5_000, counterpartyName: "Sparrate", remittance: "Dezember" });
}

await t.app.listen({ host: "127.0.0.1", port });
const address = t.app.server.address();
const server = `http://127.0.0.1:${typeof address === "object" && address ? address.port : port}`;

const stop = async (code: number) => {
    await t.close();
    await bank.close();
    process.exit(code);
};
process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));

if (run) {
    const swift = (args: string[], env: Record<string, string> = {}) =>
        new Promise<number>((done) => {
            const child = spawn("swift", args, { cwd: path.join(root, "clients/apple/Packages/MBMKit"), env: { ...process.env, ...env }, stdio: "inherit" });
            child.on("exit", (code) => done(code ?? 1));
        });
    // Built first: the pairing code would expire during a long build
    let code = await swift(["build", "--build-tests"]);
    if (code === 0) {
        code = await swift(["test"], {
            MBM_TEST_SERVER: server,
            MBM_TEST_TOKEN: token,
            MBM_TEST_FRESH_TOKEN: freshToken,
            MBM_TEST_PAIRING_CODE: await pairingCode(),
            MBM_TEST_PASSWORD: PASSWORD,
        });
    }
    await stop(code);
} else {
    // With a device token, the earlier form: works again after each start of the app
    const link = `${PAIR_URI_PREFIX}?server=${encodeURIComponent(server)}&token=${encodeURIComponent(token)}`;
    const once = pairUri(server, await pairingCode());
    console.log(`MBM-Testserver: ${server} (Benutzer Anna, Passwort ${PASSWORD})`);
    console.log(`Koppeln, beliebig oft (für MBM_PAIR): ${link}`);
    console.log(`Koppeln wie im Web-Client, einmal und fünf Minuten: ${once}`);
    console.log(await QRCode.toString(once, { type: "terminal", small: true }));
    console.log("Überweisen: Empfänger „Passt fast“, „Passt nicht“, „TAN“ (123456), „Wartet“, „Abgelehnt“ oder „Unbekannt“ zeigt den jeweiligen Ablauf.");
    console.log("Beenden mit Strg+C. Das Datenverzeichnis wird dann gelöscht.");
}
