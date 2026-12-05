// Step 0 of plans/paypal-belege.md: looks at the PayPal accounts and the FinTS current accounts and
// credit cards of a data directory and prints the analysis of paypalAnalysis.ts. Writes nothing:
// the database is opened read only, no file is written, the output goes to the terminal only.
//
//   npm run paypal-info -w server -- --data <data directory>
//
// The path counts from server/ (npm runs the script there): "--data data" is server/data. User
// name and password are asked for; the password is not shown while typed.

import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { WrongSecretError } from "../crypto/keystore.js";
import type { Db } from "../db/database.js";
import { analyse } from "./paypalAnalysis.js";
import { collect, isRecentEnough, NEEDED_MIGRATION, openReadOnly } from "./paypalCollect.js";

function usage(message?: string): never {
    if (message) console.error(message);
    console.error("Aufruf: npm run paypal-info -w server -- --data <Datenverzeichnis>");
    process.exit(1);
}

function dataDir(): string {
    const at = process.argv.indexOf("--data");
    const dir = at >= 0 ? process.argv[at + 1] : undefined;
    if (!dir) usage("--data fehlt.");
    const full = path.resolve(dir);
    if (!existsSync(path.join(full, "keystore.json")) || !existsSync(path.join(full, "mbm.db"))) usage(`In ${full} liegen keine keystore.json und mbm.db.`);
    return full;
}

/** Reads a line without showing it. */
function askHidden(prompt: string): Promise<string> {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) usage("Das Passwort lässt sich nur im Terminal eingeben.");
    return new Promise((resolve) => {
        let value = "";
        const done = () => {
            stdin.setRawMode(false);
            stdin.pause();
            stdin.off("data", onData);
            stdout.write("\n");
        };
        const onData = (chunk: string) => {
            for (const ch of chunk) {
                if (ch === "\r" || ch === "\n") {
                    done();
                    resolve(value);
                    return;
                }
                if (ch === "\u0003") {
                    done();
                    process.exit(130);
                }
                if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
                else value += ch;
            }
        };
        stdout.write(prompt);
        stdin.setRawMode(true);
        stdin.setEncoding("utf8");
        stdin.resume();
        stdin.on("data", onData);
    });
}

async function open(dir: string): Promise<Db> {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const name = (await rl.question("Benutzername: ")).trim();
    rl.close();
    const password = await askHidden("Passwort: ");
    try {
        return await openReadOnly(dir, name, password);
    } catch (err) {
        if (err instanceof WrongSecretError) usage("Benutzername oder Passwort falsch.");
        throw err;
    }
}

async function main(): Promise<void> {
    const db = await open(dataDir());
    try {
        if (!isRecentEnough(db)) usage(`Die Datenbank ist älter als ${NEEDED_MIGRATION}. Bitte zuerst MBM einmal starten.`);
        const lines = analyse(collect(db));
        console.log("\nAuswertung ohne Namen, Händler, Beträge, Daten und Referenzen. Bitte vor dem Weitergeben ansehen.");
        for (const l of lines) console.log(l);
    } finally {
        db.close();
    }
}

main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
});
