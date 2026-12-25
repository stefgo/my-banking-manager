import { useState } from "react";
import { routes, type AccessGrant, type AccessLevel, type User } from "@mbm/shared";
import { call } from "../lib/api";
import { useAccess, useAccounts, useUsers } from "../lib/queries";
import { ui } from "../lib/ui";
import { GONE, useCloseDialogWhenGone } from "../lib/useCloseWhenGone";
import { AccessDialog, LevelHelp, LevelSelect } from "../components/AccessLevels";

/** "Zugriff" of an account: what each member may do with it. The same rights as in the settings of the users. */
export function AccountAccessDialog({ accountId }: { accountId: number }) {
    const accounts = useAccounts();
    const account = (accounts.data ?? []).find((a) => a.id === accountId);
    useCloseDialogWhenGone(accounts.isSuccess && !account, GONE.account);
    const users = useUsers().data;
    const grants = useAccess().data;
    if (!account || !users || !grants) return null;
    return <Form accountId={accountId} name={account.name} users={users} grants={grants.filter((g) => g.accountId === accountId)} />;
}

function Form({ accountId, name, users, grants }: { accountId: number; name: string; users: User[]; grants: AccessGrant[] }) {
    const [levels, setLevels] = useState<ReadonlyMap<number, AccessLevel>>(() => new Map(grants.map((g) => [g.userId, g.level])));
    const members = users.filter((u) => u.role === "member");
    const admins = users.filter((u) => u.role === "admin").map((u) => u.name);
    const set = (userId: number, level: AccessLevel | null) => {
        const next = new Map(levels);
        if (level) next.set(userId, level);
        else next.delete(userId);
        setLevels(next);
    };
    return (
        <AccessDialog
            title={`Zugriff auf „${name}“`}
            ok="Zugriff geändert"
            onClose={() => ui.close()}
            save={(proof) => call(routes.setAccountAccess, { params: { id: accountId }, body: { users: [...levels].map(([userId, level]) => ({ userId, level })), ...proof } })}
        >
            <LevelHelp />
            {members.length ? (
                <div className="access-list">
                    {members.map((u) => (
                        <div className="access-row" key={u.id}>
                            <span className="access-name">{u.name}</span>
                            <LevelSelect level={levels.get(u.id) ?? null} name={u.name} onChange={(l) => set(u.id, l)} />
                        </div>
                    ))}
                </div>
            ) : (
                <p className="muted small">Es gibt noch keine Mitglieder. Du legst sie unter Einstellungen → Benutzer an.</p>
            )}
            <p className="muted small">Verwalter dürfen immer alles: {admins.join(", ")}.</p>
        </AccessDialog>
    );
}
