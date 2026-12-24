// Use cases of CSV imports and their formats.

import { can, noPermission } from "../services/access.js";
import { getAccount } from "../services/accounts.js";
import type { Change } from "../services/change.js";
import * as importFormats from "../services/importFormats.js";
import * as imports from "../services/imports.js";

type CommitArgs = Parameters<typeof imports.commitImport>;

export function commitImport(
    c: Change,
    accountId: number,
    input: {
        fileName: string;
        content: string;
        columns?: CommitArgs[4]["columns"] | undefined;
        format?: CommitArgs[4]["format"] | undefined;
        createCategories?: CommitArgs[6] | undefined;
        replaceCategoryLines?: CommitArgs[7] | undefined;
        excludeLines?: CommitArgs[8] | undefined;
    },
) {
    if (input.createCategories && !c.viewer.all) throw noPermission("Kategorien legt nur ein Verwalter an. Importiere ohne neue Kategorien.");
    const result = imports.commitImport(c.db, accountId, input.fileName, input.content, { columns: input.columns, format: input.format }, c.actor.userId, input.createCategories, input.replaceCategoryLines, input.excludeLines);
    const details = [
        `${result.imported} neu`,
        `${result.skipped} schon vorhanden`,
        result.createdCategories ? `${result.createdCategories} Kategorien angelegt` : null,
        result.recategorized ? `${result.recategorized} Kategorien geändert` : null,
        result.categoriesFilled ? `${result.categoriesFilled} Kategorien ergänzt` : null,
        result.bookingTextsFilled ? `${result.bookingTextsFilled} Umsatzarten ergänzt` : null,
        result.detailsFilled ? `${result.detailsFilled} Details ergänzt` : null,
        result.excluded ? `${result.excluded} abgewählt` : null,
    ].filter((d) => d !== null);
    // New bookings change the history before the bank's balance: the matcher looks again
    c.assessFunding(accountId);
    const account = getAccount(c.db, accountId).name;
    c.log("import", account, `${input.fileName}: ${details.join(", ")}`, { others: [{ kind: "import", id: result.importId, snapshot: { name: input.fileName, account } }] });
    c.touch("accounts", "transactions", "categories", "imports", "unread");
    return result;
}

export function undoImport(c: Change, id: number): void {
    const r = imports.undoImport(c.db, id);
    // Counter bookings in other accounts went along; refusing here takes all of it back
    if (!r.accountIds.every((accountId) => can(c.viewer, accountId, "edit"))) throw noPermission("Zu diesem Import gehören Gegenbuchungen in einem Konto, das du nicht bearbeiten darfst.");
    for (const accountId of r.accountIds) c.assessFunding(accountId);
    const refs = { others: [{ kind: "import" as const, id, snapshot: { name: r.fileName, account: getAccount(c.db, r.accountId).name } }] };
    if (r.removed > 0) c.log("import_undone", r.fileName, `${r.removed} Buchungen entfernt`, refs);
    else c.log("import_removed", r.fileName, null, refs);
    c.touch("accounts", "transactions", "categories", "imports");
}

export function createImportFormat(c: Change, input: Parameters<typeof importFormats.createImportFormat>[1]) {
    c.touch("importFormats");
    return importFormats.createImportFormat(c.db, input);
}

export function updateImportFormat(c: Change, id: number, input: Parameters<typeof importFormats.updateImportFormat>[2]) {
    c.touch("importFormats");
    return importFormats.updateImportFormat(c.db, id, input);
}

export function deleteImportFormat(c: Change, id: number): void {
    c.log("import_format_deleted", importFormats.deleteImportFormat(c.db, id));
    c.touch("importFormats");
}
