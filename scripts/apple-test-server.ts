// A real MBM server for the apps (plans/ios-app.md), on a fresh temporary data directory with
// invented data: user Anna, an offline account with three bookings, a device token. Never the
// files of a running installation, never a bank.
//
//   npm run test:apple                      swift test in clients/apple against it, then it ends
//   npm run dev:apple-server [-- --port N]  keeps running for the simulator; prints the pairing link

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { pairUri } from "@mbm/shared";
import { confirmCode, createTestApp, setUpSignedIn } from "../server/src/testing/testApp.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PASSWORD = "sehr-geheimes-passwort";
const args = process.argv.slice(2);
const run = args.includes("--run");
const portArg = args.indexOf("--port");
const port = portArg >= 0 ? Number(args[portArg + 1]) : run ? 0 : 3041;

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

const t = await createTestApp();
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
const { token } = await must("device", api<{ token: string }>("POST", "/api/devices", { name: "iPhone (Test)", code: confirmCode(t, secret) }));

await t.app.listen({ host: "127.0.0.1", port });
const address = t.app.server.address();
const server = `http://127.0.0.1:${typeof address === "object" && address ? address.port : port}`;

const stop = async (code: number) => {
    await t.close();
    process.exit(code);
};
process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));

if (run) {
    const env = { ...process.env, MBM_TEST_SERVER: server, MBM_TEST_TOKEN: token, MBM_TEST_PASSWORD: PASSWORD };
    const child = spawn("swift", ["test"], { cwd: path.join(root, "clients/apple"), env, stdio: "inherit" });
    child.on("exit", (code) => void stop(code ?? 1));
} else {
    const link = pairUri(server, token);
    console.log(`MBM-Testserver: ${server} (Benutzer Anna, Passwort ${PASSWORD})`);
    console.log(`Koppeln: ${link}`);
    console.log(await QRCode.toString(link, { type: "terminal", small: true }));
    console.log("Beenden mit Strg+C. Das Datenverzeichnis wird dann gelöscht.");
}
