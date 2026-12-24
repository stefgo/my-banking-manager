import { useState } from "react";
import { routes } from "@mbm/shared";
import { call } from "../lib/api";
import { useConnections } from "../lib/bank";
import { fieldProps } from "../lib/fields";
import { useAction } from "../lib/queries";
import { ui } from "../lib/ui";
import { Button, Modal, ModalFooter } from "../components/common";
import { Field } from "../components/form";

/** Renames a bank access, e.g. to tell two at the same bank apart. */
export function RenameAccessDialog({ connectionId }: { connectionId: number }) {
    const connection = (useConnections().data ?? []).find((c) => c.id === connectionId);
    const [name, setName] = useState(connection?.name ?? "");
    const [error, setError] = useState<string | undefined>();
    const action = useAction();
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return setError("Bitte einen Namen eingeben.");
        const ok = await action.succeeds(() => call(routes.renameConnection, { params: { id: connectionId }, body: { name: name.trim() } }), { topics: ["connections", "accounts", "activity"], ok: "Bankzugang umbenannt" });
        if (ok) ui.close();
    };
    return (
        <Modal title="Bankzugang umbenennen" onClose={() => ui.close()} narrow>
            <form className="form-grid" onSubmit={submit} noValidate>
                <Field id="ra-name" label="Name" error={error}>
                    <input className="inp" autoComplete="off" autoFocus value={name} onChange={(e) => setName(e.target.value)} {...fieldProps("ra-name", error)} />
                </Field>
                <ModalFooter>
                    <button type="button" className="btn btn-ghost" onClick={() => ui.close()}>Abbrechen</button>
                    <Button className="btn-primary" type="submit" busy={action.pending}>Umbenennen</Button>
                </ModalFooter>
            </form>
        </Modal>
    );
}
