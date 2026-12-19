// "Mit Passkey bestätigen": a passkey of the signed-in user in place of code and/or password
// (plans/passkeys-prf.md). Shown only when the browser can and the user has a passkey.

import { useState } from "react";
import { FingerprintPattern } from "lucide-react";
import type { PasskeyAssertion } from "@mbm/shared";
import { errorText } from "../lib/api";
import { passkeyErrorText, passkeyProof, passkeysSupported } from "../lib/passkey";
import { usePasskeys } from "../lib/queries";
import { Button } from "./common";

export function PasskeyConfirmButton({
    busy = false,
    onProof,
    onError,
    label = "Mit Passkey bestätigen",
}: {
    busy?: boolean;
    onProof: (proof: { passkey: PasskeyAssertion }) => Promise<unknown> | void;
    onError: (message: string) => void;
    label?: string;
}) {
    const supported = passkeysSupported();
    const passkeys = usePasskeys(supported);
    const [asking, setAsking] = useState(false);
    if (!supported || !passkeys.data?.length) return null;
    const click = async () => {
        setAsking(true);
        try {
            await onProof(await passkeyProof());
        } catch (err) {
            onError(passkeyErrorText(err) ?? errorText(err));
        } finally {
            setAsking(false);
        }
    };
    return (
        <Button className="btn-ghost passkey-confirm" busy={asking || busy} icon={FingerprintPattern} onClick={() => void click()}>
            {label}
        </Button>
    );
}
