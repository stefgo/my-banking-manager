import { useState } from "react";
import { routes, type Transfer } from "@mbm/shared";
import { ApiFailure, call, errorText } from "../../lib/api";
import { invalidate } from "../../lib/queries";
import { newRequestId } from "../../lib/transfer";
import { ui } from "../../lib/ui";

/**
 * Sends what the form or a confirmation prepared; asks for the password again where the server
 * wants it, and starts afresh (new request ID) when an earlier send of it arrived with other data.
 */
export function useSend(onSent: (id: number) => void) {
    const [sending, setSending] = useState(false);
    // One per form: sending it twice (double click, retry after a lost answer) gives the same transfer
    const [requestId, setRequestId] = useState(newRequestId);
    const send = async (fn: (requestId: string) => Promise<Transfer>, purpose = "der Überweisung"): Promise<void> => {
        setSending(true);
        try {
            const t = await fn(requestId);
            invalidate("transfers");
            onSent(t.id);
        } catch (err) {
            if (err instanceof ApiFailure && err.code === "confirm_required") {
                ui.confirmSecret({
                    secret: "password",
                    title: "Passwort bestätigen",
                    text: `Deine letzte Passworteingabe ist eine Weile her. Bitte bestätige vor ${purpose}, dass du es bist.`,
                    confirm: "Bestätigen",
                    run: (password) => call(routes.confirmPassword, { body: { password } }),
                    onDone: () => void send(fn, purpose),
                });
            } else {
                // An earlier send of this form arrived with other data: it shows in the history; sending
                // again is a new transfer, and only on purpose
                if (err instanceof ApiFailure && err.code === "request_id_conflict") {
                    setRequestId(newRequestId());
                    invalidate("transfers");
                }
                ui.toast(errorText(err), "error");
            }
        } finally {
            setSending(false);
        }
    };
    return { send, sending };
}
