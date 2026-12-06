// Step 0 of plans/paypal-belege.md: looks at the PayPal accounts and the FinTS current accounts and
// credit cards of a data directory and prints the analysis of paypalAnalysis.ts. Writes nothing:
// the database is opened read only, no file is written, the output goes to the terminal only.
//
//   npm run paypal-info -w server -- --data <data directory>
//
// The path counts from server/ (npm runs the script there): "--data data" is server/data. User
// name and password are asked for; the password is not shown while typed.

import { cli } from "./cli.js";
import { analyse } from "./paypalAnalysis.js";
import { collect, isRecentEnough, NEEDED_MIGRATION } from "./paypalCollect.js";

const { usage, dataDir, open, run } = cli("paypal-info");

run(async () => {
    const db = await open(dataDir());
    try {
        if (!isRecentEnough(db)) usage(`Die Datenbank ist älter als ${NEEDED_MIGRATION}. Bitte zuerst MBM einmal starten.`);
        const lines = analyse(collect(db));
        console.log("\nAuswertung ohne Namen, Händler, Beträge, Daten und Referenzen. Bitte vor dem Weitergeben ansehen.");
        for (const l of lines) console.log(l);
    } finally {
        db.close();
    }
});
