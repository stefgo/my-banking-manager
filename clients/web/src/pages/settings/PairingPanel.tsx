import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { pairUri, routes, type Device, type PasskeyAssertion } from "@mbm/shared";
import { Button, Hint } from "../../components/common";
import { CodeInput, Field } from "../../components/form";
import { Ic } from "../../components/icons";
import { PasskeyConfirmButton } from "../../components/PasskeyConfirm";
import { QrCode } from "../../components/QrCode";
import { showSecretError } from "../../lib/accessForm";
import { call } from "../../lib/api";
import { isUnencrypted } from "../../lib/connection";
import { codeProblem, fieldProps, focusFirstError, type FieldErrors } from "../../lib/fields";
import { useAction } from "../../lib/queries";

/** A code under way. It is held here only, and gone with the page. */
interface Pairing {
    code: string;
    name: string;
    /** By the clock of this browser, counted from the answer. */
    ends: number;
    /** The user's devices when it started: the paired one is new. */
    known: ReadonlySet<number>;
}

/** Seconds until `ends`, counted down; 0 once it is over. */
function useSecondsLeft(ends: number): number {
    const left = () => Math.max(0, Math.ceil((ends - Date.now()) / 1000));
    const [seconds, setSeconds] = useState(left);
    useEffect(() => {
        const timer = setInterval(() => setSeconds(left()), 1000);
        return () => clearInterval(timer);
    });
    return seconds;
}

/** Pairs an app: name and code first, then the QR code until an app has used it or it expires. */
export function PairingPanel({ devices }: { devices: Device[] }) {
    const [pairing, setPairing] = useState<Pairing | null>(null);
    const paired = pairing && devices.find((d) => d.kind === "device" && d.name === pairing.name && !pairing.known.has(d.id));
    return (
        <>
            <div className="panel-head mt-[18px]">
                <h3>App koppeln (iOS)</h3>
            </div>
            {isUnencrypted(window.location) && (
                <Hint tone="bad">
                    Diese Seite ist über http:// geöffnet. Ein hier gekoppeltes Gerät verbindet sich ebenso unverschlüsselt: Wer im
                    selben Netz mitliest, sieht Zugang und Bankdaten. Öffne MBM zum Koppeln über https://.
                </Hint>
            )}
            {!pairing && <PairingForm onStarted={(code, name, seconds) => setPairing({ code, name, ends: Date.now() + seconds * 1000, known: new Set(devices.map((d) => d.id)) })} />}
            {pairing && paired && (
                <div className="form-grid">
                    <p role="status">„{paired.name}“ ist gekoppelt.</p>
                    <p className="hint">
                        <Ic icon={ShieldCheck} size={14} />
                        Meldet deine App dagegen, der Code sei schon verwendet, hat ihn jemand anderes benutzt. Melde „{paired.name}“ dann oben
                        ab.
                    </p>
                    <button className="btn btn-sm justify-self-start" onClick={() => setPairing(null)}>Fertig</button>
                </div>
            )}
            {pairing && !paired && <PairingCode key={pairing.code} pairing={pairing} onClose={() => setPairing(null)} />}
        </>
    );
}

function PairingCode({ pairing, onClose }: { pairing: Pairing; onClose: () => void }) {
    const seconds = useSecondsLeft(pairing.ends);
    if (seconds === 0) {
        return (
            <div className="form-grid">
                <p role="status">Der Code ist abgelaufen.</p>
                <button className="btn btn-sm justify-self-start" onClick={onClose}>Neuen Code erzeugen</button>
            </div>
        );
    }
    return (
        <div className="form-grid">
            <QrCode uri={pairUri(window.location.origin, pairing.code)} label="QR-Code zum Koppeln der iOS-App" />
            <div className="recovery">{pairing.code}</div>
            <p className="hint">
                <Ic icon={ShieldCheck} size={14} />
                <span>
                    Scanne den QR-Code mit der App oder gib dort Adresse und Code ein. Er gilt für ein Gerät und noch{" "}
                    <span className="num">{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</span> Minuten.
                </span>
            </p>
            <button className="btn btn-sm justify-self-start" onClick={onClose}>Schließen</button>
        </div>
    );
}

function PairingForm({ onStarted }: { onStarted: (code: string, name: string, seconds: number) => void }) {
    const action = useAction();
    const [name, setName] = useState("");
    const [code, setCode] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const nameProblem = () => (name.trim() ? undefined : "Bitte einen Namen für das Gerät eingeben.");
    const start = async (proof: { code: string } | { passkey: PasskeyAssertion }) => {
        const r = await action.run(() => call(routes.startPairing, { body: { name: name.trim(), ...proof } }), {
            onError: (err) => showSecretError(err, setErrors, { code: { id: "dev-code", clear: () => setCode("") } }),
        });
        if (r) onStarted(r.code, name.trim(), r.validSeconds);
    };
    return (
        <form
            className="form-grid"
            noValidate
            onSubmit={async (e) => {
                e.preventDefault();
                const next: FieldErrors = { "dev-name": nameProblem(), "dev-code": codeProblem(code) };
                setErrors(next);
                if (focusFirstError(next)) return;
                await start({ code });
            }}
        >
            <Field id="dev-name" label="Gerätename" error={errors["dev-name"]}>
                <input className="inp inp-sm" placeholder="z. B. iPhone" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} {...fieldProps("dev-name", errors["dev-name"])} />
            </Field>
            <CodeInput id="dev-code" label="Dein Code aus der Authenticator-App" value={code} onChange={setCode} error={errors["dev-code"]} autoFocus={false} />
            <span className="row-actions leading justify-self-start">
                <Button className="btn-sm" type="submit" busy={action.pending}>QR-Code erzeugen</Button>
                <PasskeyConfirmButton
                    busy={action.pending}
                    label="Mit Passkey erzeugen"
                    onError={(m) => setErrors({ "dev-code": m })}
                    onProof={async (proof) => {
                        const next: FieldErrors = { "dev-name": nameProblem() };
                        setErrors(next);
                        if (focusFirstError(next)) return;
                        await start(proof);
                    }}
                />
            </span>
        </form>
    );
}
