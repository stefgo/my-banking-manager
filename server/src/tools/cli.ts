// What the tools in this folder share: the data directory from the command line, signing in with
// user name and password (the password not shown while typed), and opening the database read only.
// None of it writes: the database is opened with query_only, and no file is written.

import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { KeyStore, WrongSecretError } from "../crypto/keystore.js";
import { openDatabaseReadOnly, type Db } from "../db/database.js";

/** Unlocks the data key with the password and opens the database read only; the key is wiped. */
export async function openReadOnly(dataDir: string, name: string, password: string): Promise<Db> {
    const { dataKey } = await new KeyStore(path.join(dataDir, "keystore.json")).unlockWithPassword({ name }, password);
    try {
        return openDatabaseReadOnly(path.join(dataDir, "mbm.db"), dataKey);
    } finally {
        dataKey.fill(0);
    }
}

/** Command-line helpers of the tool run by `npm run <command> -w server`. */
export function cli(command: string) {
    const usage = (message?: string): never => {
        if (message) console.error(message);
        console.error(`Aufruf: npm run ${command} -w server -- --data <Datenverzeichnis>`);
        process.exit(1);
    };

    /** The data directory after --data; it counts from server/, where npm runs the script. */
    const dataDir = (): string => {
        const at = process.argv.indexOf("--data");
        const dir = at >= 0 ? process.argv[at + 1] : undefined;
        if (!dir) usage("--data fehlt.");
        const full = path.resolve(dir!);
        if (!existsSync(path.join(full, "keystore.json")) || !existsSync(path.join(full, "mbm.db"))) usage(`In ${full} liegen keine keystore.json und mbm.db.`);
        return full;
    };

    /** Reads a line without showing it. */
    const askHidden = (prompt: string): Promise<string> => {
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
    };

    /** Asks for user name and password and opens the data directory read only. */
    const open = async (dir: string): Promise<Db> => {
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
    };

    /** Runs `main`, printing an error as its message only. */
    const run = (main: () => Promise<void>): void => {
        main().catch((err: unknown) => {
            console.error(err instanceof Error ? err.message : String(err));
            process.exit(1);
        });
    };

    return { usage, dataDir, open, run };
}
