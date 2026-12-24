// What the signed-in user may do, for showing and hiding. The server checks every request itself; what is not
// allowed is not shown at all, rather than greyed out.

import { allows, type AccessLevel, type Account, type Me } from "@mbm/shared";
import { queryClient, useAccounts, useMe } from "./queries";

/** Whether the user may do this with the account; false for one that is not theirs to see. */
export const can = (account: Pick<Account, "access"> | undefined, needed: AccessLevel): boolean => allows(account?.access ?? null, needed);

/** Administrators keep groups, categories, rules, formats, users and the system. */
export const useIsAdmin = (): boolean => useMe(true).data?.role === "admin";

/** The same outside of components, from what is loaded. */
export const isAdmin = (): boolean => queryClient.getQueryData<Me | null>(["me"])?.role === "admin";

/** Whether there is an account the user may enter bookings into. */
export const useCanEditAny = (): boolean => (useAccounts().data ?? []).some((a) => can(a, "edit"));

export const LEVEL_NAMES: Record<AccessLevel, string> = { read: "Ansehen", edit: "Bearbeiten", manage: "Verwalten" };

/** Shown where the other side of a pair lies in an account the user does not see. */
export const HIDDEN_ACCOUNT = "einem Konto ohne Zugriff";
