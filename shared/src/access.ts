// Permissions: a role for the installation and, for members, a level per account. The server decides
// (http/route.ts, services/access.ts); clients use the same comparison to leave out what is refused.

import { z } from "zod";

/** admin: everything on all accounts, users and the installation; member: only what the levels allow. */
export const Role = z.enum(["admin", "member"]);
export type Role = z.infer<typeof Role>;

/** What a member may do with an account, each level includes the ones before; without one the account does not exist for them. */
export const ACCESS_LEVELS = ["read", "edit", "manage"] as const;
export const AccessLevel = z.enum(ACCESS_LEVELS);
export type AccessLevel = z.infer<typeof AccessLevel>;

/** Whether `level` allows what needs `needed`. */
export const allows = (level: AccessLevel | null | undefined, needed: AccessLevel): boolean =>
    level != null && ACCESS_LEVELS.indexOf(level) >= ACCESS_LEVELS.indexOf(needed);
