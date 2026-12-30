// Choosing what users may do with accounts: one select per account or user, and the dialog around it, which
// takes the code or a passkey.

import { useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { ACCESS_LEVELS, type AccessLevel, type PasskeyAssertion } from "@mbm/shared";
import { showSecretError } from "../lib/accessForm";
import { codeProblem, focusFirstError, type FieldErrors } from "../lib/fields";
import { useAccounts, useAction, useGroups } from "../lib/queries";
import { LEVEL_NAMES } from "../lib/rights";
import { accountTree, type TreeNode } from "../lib/tree";
import { Button, Modal, ModalFooter } from "./common";
import { CodeInput } from "./form";
import { Tile } from "./icons";
import { PasskeyConfirmButton } from "./PasskeyConfirm";
import { Select } from "./Select";

type Choice = AccessLevel | "none";
const CHOICES = [{ value: "none" as Choice, label: "Kein Zugriff" }, ...ACCESS_LEVELS.map((l) => ({ value: l as Choice, label: LEVEL_NAMES[l] }))];

/** What the levels mean, for the head of both dialogs. */
export function LevelHelp() {
    return (
        <p className="muted small">
            <b>Ansehen:</b> Umsätze, Salden und Aufträge. <b>Bearbeiten:</b> dazu Kategorien zuordnen, buchen, importieren und mit eigener Bank-Anmeldung überweisen. <b>Verwalten:</b> dazu Infos und Anfangssaldo ändern, das Konto auflösen und löschen.
        </p>
    );
}

export function LevelSelect({ level, name, onChange }: { level: AccessLevel | null; name: string; onChange: (level: AccessLevel | null) => void }) {
    return <Select<Choice> small className="access-select" ariaLabel={`Zugriff auf „${name}“`} value={level ?? "none"} options={CHOICES} onChange={(v) => onChange(v === "none" ? null : v)} />;
}

const accountIds = (n: TreeNode): number[] => (n.kind === "account" ? [n.account.id] : n.children.flatMap(accountIds));

/** The accounts in the tree of the sidebar. A group sets all accounts in it now; one added later is not included. */
export function AccountLevels({ levels, onChange }: { levels: ReadonlyMap<number, AccessLevel>; onChange: (levels: Map<number, AccessLevel>) => void }) {
    const nodes = accountTree(useGroups().data ?? [], useAccounts().data ?? []);
    const set = (ids: number[], level: AccessLevel | null) => {
        const next = new Map(levels);
        for (const id of ids) {
            if (level) next.set(id, level);
            else next.delete(id);
        }
        onChange(next);
    };
    const row = (n: TreeNode, depth: number): ReactNode => {
        const ids = accountIds(n);
        if (!ids.length) return null;
        const { name, icon, color } = n.kind === "group" ? n.group : n.account;
        const chosen = ids.map((id) => levels.get(id) ?? null);
        const same = chosen.every((l) => l === chosen[0]);
        return (
            <div key={`${n.kind}${ids[0]}-${name}`}>
                <div className={`access-row ${n.kind === "group" ? "is-group" : ""}`} style={{ paddingInlineStart: depth * 18 }}>
                    <Tile icon={icon} color={color} size={13} className="ti-s" />
                    <span className="access-name">{name}</span>
                    {same ? (
                        <LevelSelect level={chosen[0] ?? null} name={name} onChange={(l) => set(ids, l)} />
                    ) : (
                        <Select<Choice | "mixed"> small className="access-select" ariaLabel={`Zugriff auf „${name}“`} value="mixed" options={[{ value: "mixed", label: "Verschieden", disabled: true }, ...CHOICES]} onChange={(v) => v !== "mixed" && set(ids, v === "none" ? null : v)} />
                    )}
                </div>
                {n.kind === "group" && n.children.map((c) => row(c, depth + 1))}
            </div>
        );
    };
    if (!nodes.length) return <p className="muted small">Es gibt noch keine Konten.</p>;
    return <div className="access-list">{nodes.map((n) => row(n, 0))}</div>;
}

/** A dialog that changes rights: confirmed with the code or a passkey. `save` sends them with the proof. */
export function AccessDialog({ title, ok, onClose, save, children }: { title: string; ok: string; onClose: () => void; save: (proof: { code: string } | { passkey: PasskeyAssertion }) => Promise<unknown>; children: ReactNode }) {
    const [code, setCode] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const action = useAction();
    const send = async (proof: { code: string } | { passkey: PasskeyAssertion }) => {
        const r = await action.run(() => save(proof), {
            topics: ["users", "activity"],
            ok,
            onError: (err) => showSecretError(err, setErrors, { code: { id: "ac-code", clear: () => setCode("") } }),
        });
        if (r) onClose();
    };
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const next: FieldErrors = { "ac-code": codeProblem(code) };
        setErrors(next);
        if (focusFirstError(next)) return;
        await send({ code });
    };
    return (
        <Modal title={title} onClose={onClose}>
            <form className="form-grid wide roomy" onSubmit={submit} noValidate>
                {children}
                <CodeInput id="ac-code" label="Dein Code aus der Authenticator-App" value={code} onChange={setCode} error={errors["ac-code"]} autoFocus={false} />
                <PasskeyConfirmButton busy={action.pending} onProof={(proof) => send(proof)} onError={(m) => setErrors({ "ac-code": m })} label="Mit Passkey statt Code bestätigen" />
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" icon={ShieldCheck} busy={action.pending}>Speichern</Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}
