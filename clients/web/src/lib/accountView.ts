// The own name, symbol and colour of an account: only the signed-in user sees them.

import { routes, type Account } from "@mbm/shared";
import { call } from "./api";
import type { useAction } from "./queries";

/** Stores what the user changed of their view of the account; null follows the account again. */
export function changeAccountView(action: ReturnType<typeof useAction>, id: number, view: { name?: string | null; icon?: string; color?: string | null }): void {
    // Without a colour the pickers mean "none", which accounts do not have
    const { color, ...rest } = view;
    void action.run(() => call(routes.setAccountView, { params: { id }, body: { ...rest, ...(color && { color }) } }), {
        // The search finds an account by the own name too, and the log names it so
        topics: view.name === undefined ? ["accounts"] : ["accounts", "transactions", "activity"],
    });
}

/** Whether the user gave the account another name than the one it started with. */
export const hasOwnName = (a: Pick<Account, "name" | "accountName">): boolean => a.name !== a.accountName;
