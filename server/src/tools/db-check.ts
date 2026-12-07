// Step 0b of plans/datenbank-neuordnung.md: counts, for each step of the reordering, what its
// migration takes over and which rows contradict each other. Writes nothing: the database is opened
// read only, no file is written, the output goes to the terminal only, and it holds counts only.
//
//   npm run db-check -w server -- --data <data directory>
//
// The path counts from server/ (npm runs the script there): "--data data" is server/data. User
// name and password are asked for; the password is not shown while typed.

import { cli } from "./cli.js";
import { CHECK_SCHEMA, checkDatabase, formatCheck, schemaState } from "./dbCheck.js";

const { usage, dataDir, open, run } = cli("db-check");

run(async () => {
    const db = await open(dataDir());
    try {
        const state = schemaState(db);
        if (state === "older") usage(`Die Datenbank ist älter als ${CHECK_SCHEMA}. Bitte zuerst MBM einmal starten.`);
        if (state === "newer") usage(`Die Datenbank ist schon weiter als ${CHECK_SCHEMA}; die Prüfung gilt für den Stand davor.`);
        console.log("\nPrüfung für die Neuordnung der Datenbank: nur Anzahlen, keine Namen, Beträge, Daten oder Texte.");
        for (const l of formatCheck(checkDatabase(db))) console.log(l);
    } finally {
        db.close();
    }
});
