// Before a beta (plans/datenbank-neuordnung.md, "Prüfung"): runs the migrations after 0037 on a copy
// of the database in memory and compares before and after. Writes nothing: the database is opened
// read only, the copy lives in memory only, the output goes to the terminal only, and it holds
// counts and the internal numbers of accounts only.
//
//   npm run db-compare -w server -- --data <data directory>
//
// The path counts from server/ (npm runs the script there): "--data data" is server/data. User
// name and password are asked for; the password is not shown while typed.

import { cli } from "./cli.js";
import { CHECK_SCHEMA, schemaState } from "./dbCheck.js";
import { compareDatabase, formatCompare } from "./dbCompare.js";

const { usage, dataDir, open, run } = cli("db-compare");

run(async () => {
    const db = await open(dataDir());
    try {
        const state = schemaState(db);
        if (state === "older") usage(`Die Datenbank ist älter als ${CHECK_SCHEMA}. Bitte zuerst MBM einmal starten.`);
        if (state === "newer") usage(`Die Datenbank ist schon weiter als ${CHECK_SCHEMA}; der Vergleich gilt für den Stand davor.`);
        console.log("\nVergleich vor und nach der Neuordnung der Datenbank, an einer Kopie im Arbeitsspeicher.");
        console.log("Nur Anzahlen und die internen Nummern der Konten, keine Namen, Beträge, Daten oder Texte.\n");
        for (const l of formatCompare(compareDatabase(db))) console.log(l);
    } finally {
        db.close();
    }
});
