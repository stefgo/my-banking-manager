import { useEffect, useMemo, useState } from "react";
import { Check, Folder, Landmark, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { groupCardNumber, groupIban, isEuro, routes, type BankConnection } from "@mbm/shared";
import { call, errorText } from "../lib/api";
import { refreshBank, useConnections } from "../lib/bank";
import { invalidate } from "../lib/queries";
import { useBankOperation } from "../lib/bankOperation";
import { isPaypalAccess } from "../lib/psd2";
import { ui } from "../lib/ui";
import { plural } from "../lib/format";
import { Button, Hint, Modal, ModalFooter, Switch } from "../components/common";
import { Field } from "../components/form";
import { hintId } from "../lib/fields";
import { Picker, PickerButton } from "../components/pickers";
import { Ic } from "../components/icons";
import { Approval } from "../components/Approval";
import { useScopeItems } from "../components/pickItems";
import { ChoiceItem, ChoiceList } from "../components/Choice";

type Step = "bank" | "login" | "method" | "accounts" | "done";
type Method = { id: string; name: string; decoupled: boolean; needsMedium: boolean };
const KIND_NAME: Record<string, string> = { loan: "Darlehen", depot: "Depot", other: "Sonstiges Konto" };

type Offered = { externalId: string; name: string; iban: string | null; cardNumber: string | null; owner: string; currency: string; kind: string; supported: boolean; noAccess: boolean; accountId: number | null; ignored: boolean; heldBy: string | null };

/** Whether the account can be picked: a kind MBM knows, and not in MBM through another access. */
const canPick = (a: Offered) => a.supported && a.heldBy === null && !a.noAccess;

/**
 * Sets up a bank access: find the bank, FinTS address, login name and PIN, TAN method, take
 * over accounts. With accesses to that bank already, the user adds a further one with a name of its
 * own or joins one without an own login; an own login is never replaced from here. With `connectionId` it starts at the login (access exists, own login missing);
 * with `start: "accounts"` at taking over (a PSD2 access right after its approval, a web access
 * right after user name and password: there the account list asks for the approval in the app).
 * New accounts left unpicked are ignored: a fetch no longer reports them as new.
 * A PIN that should not be stored stays in this dialog's state only.
 */
export function BankSetupDialog({ connectionId, start }: { connectionId?: number; start?: "accounts" }) {
    const [step, setStep] = useState<Step>(start === "accounts" && connectionId ? "accounts" : connectionId ? "login" : "bank");
    const [conn, setConn] = useState<number | null>(connectionId ?? null);
    const [error, setError] = useState<string | null>(null);
    // Right after a PSD2 approval the dialog starts with the account list, no PIN or TAN involved
    const startedAtAccounts = start === "accounts" && !!connectionId;
    const [busy, setBusy] = useState(startedAtAccounts);
    const { pending, outcome, approval } = useBankOperation(setError);
    const connections = useConnections().data;
    const connection = (connections ?? []).find((c) => c.id === conn);

    // Step "bank"
    const [query, setQuery] = useState("");
    const [bank, setBank] = useState<{ blz: string; name: string; place: string } | null>(null);
    const [url, setUrl] = useState("https://");
    /** With accesses to the bank already: "new", or the id of the one to join. */
    const [target, setTarget] = useState<string | null>(null);
    const [accessName, setAccessName] = useState("");
    // Step "login"
    const [loginName, setLoginName] = useState("");
    const [pin, setPin] = useState("");
    const [savePin, setSavePin] = useState(true);
    // Step "method"
    const [methods, setMethods] = useState<Method[]>([]);
    const [method, setMethod] = useState("");
    // Fixed when the methods arrive, so the label does not follow the selection
    const [recommended, setRecommended] = useState<string | null>(null);
    const [media, setMedia] = useState<string[] | null>(null);
    const [medium, setMedium] = useState("");
    // Step "accounts"
    const [offered, setOffered] = useState<Offered[] | null>(null);
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [group, setGroup] = useState("");

    useEffect(() => () => setPin(""), []);

    const search = useQuery({
        queryKey: ["banks", query.trim()],
        queryFn: () => call(routes.searchBanks, { query: { q: query.trim() } }),
        enabled: query.trim().length >= 2 && !bank,
        staleTime: Infinity,
    });

    const scopeItems = useScopeItems(false);
    const groups = useMemo(() => scopeItems.filter((x) => x.value.startsWith("group:")), [scopeItems]);
    const groupItems = useMemo(() => [{ value: "top", label: "Oberste Ebene", top: true }, ...groups], [groups]);
    const groupItem = groups.find((g) => g.value === group);
    const pinBody = savePin ? {} : { pin };

    /** Runs a call; an answer "approval" shows the approval and continues with `done`. */
    const run = async (fn: () => Promise<void>) => {
        setError(null);
        setBusy(true);
        try {
            await fn();
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };
    // Accesses to the picked bank: the own login of one stays as it is, one without can be joined
    const sameBank = bank ? (connections ?? []).filter((c) => c.kind === "fints" && c.fints.blz === bank.blz) : [];
    const joinable = sameBank.filter((c) => !c.myLogin);
    const further = sameBank.length > 0;
    const adding = joinable.length === 0 || target === "new";
    const nameTaken = (connections ?? []).some((c) => c.name.toLowerCase() === accessName.trim().toLowerCase());

    const pickBank = (b: { blz: string; name: string; place: string }) => {
        setBank(b);
        setTarget(null);
        // The same bank has the same address, as a rule
        const known = (connections ?? []).find((c) => c.kind === "fints" && c.fints.blz === b.blz);
        setUrl(known?.kind === "fints" ? known.fints.fintsUrl : "https://");
    };

    const createConnection = () =>
        run(async () => {
            if (!bank) return;
            if (!adding) {
                setConn(Number(target));
                return setStep("login");
            }
            const c: BankConnection = await call(routes.createConnection, { body: { blz: bank.blz, fintsUrl: url.trim(), ...(further ? { additional: true, name: accessName.trim() } : {}) } });
            refreshBank();
            setConn(c.id);
            if (c.myLogin) {
                ui.toast(`Du bist bei ${c.name} schon angemeldet.`);
                return ui.close();
            }
            setStep("login");
        });

    const setLogin = () =>
        run(async () => {
            const r = await call(routes.setLogin, { params: { id: conn! }, body: { loginName: loginName.trim(), pin, savePin } });
            if (savePin) setPin("");
            setMethods(r.tanMethods);
            const app = r.tanMethods.find((m) => m.decoupled)?.id ?? null;
            setRecommended(app);
            setMethod(app ?? r.tanMethods[0]?.id ?? "");
            refreshBank();
            setStep("method");
        });

    const chosen = methods.find((m) => m.id === method);

    const fetchMedia = () =>
        run(async () => {
            // The bank wants the dialog opened with the chosen method, so store it first.
            await call(routes.chooseTanMethod, { params: { id: conn! }, body: { tanMethod: method } });
            const o = await call(routes.tanMedia, { params: { id: conn! }, body: pinBody });
            outcome(o, (d) => {
                // The bank lists all media; offer the active ones if there are any.
                const active = d.media.filter((m) => m.active);
                const names = (active.length > 0 ? active : d.media).map((m) => m.name).filter(Boolean);
                setMedia(names);
                setMedium(names[0] ?? "");
            });
        });

    const loadAccounts = async (body: { pin?: string }) => {
        const o = await call(routes.offeredAccounts, { params: { id: conn! }, body });
        outcome(o, (d) => {
            setOffered(d.accounts);
            // Accounts left out before stay out until picked again
            setPicked(new Set(d.accounts.filter((a) => canPick(a) && !a.ignored).map((a) => a.externalId)));
        });
    };

    const fetchAccounts = () =>
        run(async () => {
            await call(routes.chooseTanMethod, { params: { id: conn! }, body: { tanMethod: method, ...(medium.trim() ? { tanMedium: medium.trim() } : {}) } });
            setStep("accounts");
            await loadAccounts(pinBody);
        });

    useEffect(() => {
        if (!startedAtAccounts) return;
        loadAccounts({})
            .catch((err: unknown) => setError(errorText(err)))
            .finally(() => setBusy(false));
        // once, when the dialog opens
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // New accounts not picked are left out: a fetch no longer reports them
    const leftOut = (offered ?? []).filter((a) => canPick(a) && a.accountId === null && !picked.has(a.externalId)).map((a) => a.externalId);

    const importAccounts = () =>
        run(async () => {
            const groupId = group ? Number(group.slice(6)) : null;
            const r = await call(routes.importAccounts, { params: { id: conn! }, body: { accounts: [...picked].map((externalId) => ({ externalId, groupId })), ignore: leftOut } });
            refreshBank();
            invalidate("groups");
            setPin("");
            ui.toast(`${plural(r.created.length, "Konto", "Konten")} übernommen${r.linked.length ? `, ${r.linked.length} verknüpft` : ""}`);
            // A new PayPal account goes on with the rules that book its debits from current account and card
            if (connection && isPaypalAccess(connection) && r.created.length) ui.open({ kind: "paypalRules", accountId: r.created[0]! });
            else ui.close();
        });

    const title = step === "bank" ? "Bank hinzufügen" : step === "login" ? "Bei der Bank anmelden" : step === "method" ? "TAN-Verfahren wählen" : "Konten übernehmen";

    return (
        <Modal title={title} onClose={() => ui.close()}>
            <div className="form-grid wide roomy">
                {error && <Hint tone="bad">{error}</Hint>}

                {approval && <Approval {...approval} />}

                {step === "bank" && (
                    <>
                        {!bank ? (
                            <Field id="bs-q" label="Bank" hint="Bankleitzahl, BIC oder Name, z. B. „Kreissparkasse Köln“">
                                <div className="inp-icon">
                                    <Ic icon={Search} size={15} />
                                    <input id="bs-q" className="inp" autoFocus autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
                                </div>
                            </Field>
                        ) : (
                            <div className="bank-item on">
                                <span className="acc-ic"><Ic icon={Landmark} size={16} /></span>
                                <span><b>{bank.name}</b><small>{bank.place} · BLZ {bank.blz}</small></span>
                                <button className="btn btn-sm btn-ghost" type="button" onClick={() => setBank(null)}>Ändern</button>
                            </div>
                        )}
                        {!bank && (search.data ?? []).length > 0 && (
                            <div className="kind-list bank-results">
                                {(search.data ?? []).map((b) => (
                                    <button key={b.blz} className="bank-item" type="button" onClick={() => pickBank(b)}>
                                        <span className="acc-ic"><Ic icon={Landmark} size={16} /></span>
                                        <span><b>{b.name}</b><small>{b.place} · BLZ {b.blz}</small></span>
                                    </button>
                                ))}
                            </div>
                        )}
                        {bank && (
                            <>
                                {joinable.length > 0 ? (
                                    <ChoiceList label="Zugang zu dieser Bank" value={target} onChange={setTarget}>
                                        <ChoiceItem value="new" title="Weiteren Zugang anlegen" text="Mit eigenem Namen und eigenen Konten, z. B. für eine zweite Anmeldung bei der Bank" />
                                        {joinable.map((c) => (
                                            <ChoiceItem
                                                key={c.id}
                                                value={String(c.id)}
                                                title={`„${c.name}“ mitnutzen`}
                                                text={`Für gemeinsame Konten: Du fügst deine eigene Anmeldung hinzu${c.otherLogins.length ? `. Angemeldet: ${c.otherLogins.map((o) => o.userName).join(", ")}` : ""}`}
                                            />
                                        ))}
                                    </ChoiceList>
                                ) : (
                                    further && <Hint>Bei dieser Bank bist du schon über {sameBank.map((c) => `„${c.name}“`).join(", ")} angemeldet. Hier legst du einen weiteren Zugang mit einer anderen Anmeldung an.</Hint>
                                )}
                                {adding && further && (
                                    <Field id="bs-name" label="Name des Zugangs" error={accessName.trim() && nameTaken ? "So heißt schon ein Bankzugang." : undefined} hint="Damit du die Zugänge unterscheidest, z. B. „Sparkasse geschäftlich“">
                                        <input id="bs-name" className="inp" autoFocus autoComplete="off" maxLength={80} value={accessName} onChange={(e) => setAccessName(e.target.value)} />
                                    </Field>
                                )}
                                {adding && (
                                    <Field id="bs-url" label="FinTS-Adresse" hint="Steht im Online-Banking deiner Bank, meist unter „Online-Banking-Software“ oder „HBCI/FinTS“. Beginnt mit https://.">
                                        <input id="bs-url" className="inp" autoFocus={!further} autoComplete="off" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)} />
                                    </Field>
                                )}
                                <ModalFooter>
                                    <Button className="btn-primary" busy={busy} disabled={!connections || (adding ? !/^https:\/\/\S+\.\S+/.test(url.trim()) || (further && (!accessName.trim() || nameTaken)) : target === null)} onClick={() => void createConnection()}>
                                        {adding ? "Bank prüfen" : "Weiter"}
                                    </Button>
                                </ModalFooter>
                            </>
                        )}
                    </>
                )}

                {step === "login" && (
                    <form className="form-grid wide roomy" onSubmit={(e) => (e.preventDefault(), void setLogin())}>
                        <Field id="bs-login" label="Anmeldename" hint="Wie im Online-Banking: Anmeldename, Legitimations-ID oder Kontonummer">
                            <input id="bs-login" className="inp" autoFocus autoComplete="off" value={loginName} onChange={(e) => setLoginName(e.target.value)} />
                        </Field>
                        <Field id="bs-pin" label="PIN">
                            <input id="bs-pin" className="inp" type="password" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} />
                        </Field>
                        <div className="switch-row">
                            <span>
                                <b>PIN speichern</b>
                                <small>{savePin ? "Verschlüsselt, nur mit deiner Anmeldung an MBM lesbar. Abrufe laufen ohne PIN-Eingabe." : "MBM fragt die PIN bei jedem Abruf. Sie wird nirgends gespeichert."}</small>
                            </span>
                            <Switch checked={savePin} onChange={setSavePin} label="PIN speichern" />
                        </div>
                        <ModalFooter>
                            <Button className="btn-primary" type="submit" busy={busy} disabled={!loginName.trim() || !pin}>
                                Anmelden
                            </Button>
                        </ModalFooter>
                    </form>
                )}

                {step === "method" && (
                    <>
                        <Hint>Mit dem TAN-Verfahren gibst du Abrufe und Überweisungen bei der Bank frei. Deine Bank bietet dir diese Verfahren an. Nimm das, das du auch sonst im Online-Banking nutzt.</Hint>
                        <ChoiceList label="TAN-Verfahren" value={method || null} onChange={(id) => (setMethod(id), setMedia(null), setMedium(""))}>
                            {methods.map((m) => (
                                <ChoiceItem
                                    key={m.id}
                                    value={m.id}
                                    title={m.name}
                                    text={m.decoupled ? "Du bestätigst in der App deiner Bank, ohne TAN-Eingabe" : "Du gibst eine TAN ein, die dir App oder TAN-Generator anzeigt"}
                                    end={m.id === recommended ? <span className="badge">Empfohlen</span> : undefined}
                                />
                            ))}
                        </ChoiceList>
                        {chosen?.needsMedium && (
                            media === null ? (
                                <Field id="bs-media" label="Gerät" hint="Für dieses Verfahren will die Bank wissen, auf welchem Gerät du freigibst, etwa dein Handy mit der App. MBM fragt die Namen bei der Bank ab; dabei kann schon eine Freigabe nötig sein.">
                                    <div>
                                        <Button id="bs-media" busy={busy && !pending} onClick={() => void fetchMedia()}>Geräte abrufen</Button>
                                    </div>
                                </Field>
                            ) : media.length === 0 ? (
                                <Field id="bs-medium" label="Gerät" hint="Die Bank hat keine Geräte gemeldet. Gib die Bezeichnung so ein, wie sie in der App oder im Online-Banking steht.">
                                    <input id="bs-medium" className="inp" autoComplete="off" value={medium} onChange={(e) => setMedium(e.target.value)} />
                                </Field>
                            ) : (
                                <Field id="bs-medium" label="Gerät" hint="Wähle das Gerät, auf dem du freigibst.">
                                    <ChoiceList id="bs-medium" label="Gerät" aria-describedby={hintId("bs-medium")} value={medium || null} onChange={setMedium}>
                                        {media.map((m) => (
                                            <ChoiceItem key={m} value={m} title={m} />
                                        ))}
                                    </ChoiceList>
                                </Field>
                            )
                        )}
                        {chosen && <Hint>Beim Abruf der Konten fragt die Bank meist nach {chosen.decoupled ? "einer Freigabe in der App" : "einer TAN"}.</Hint>}
                        <ModalFooter>
                            <Button className="btn-primary" busy={busy && !pending} disabled={!method || (chosen?.needsMedium && !medium.trim()) || !!pending} onClick={() => void fetchAccounts()}>
                                Kontenliste abrufen
                            </Button>
                        </ModalFooter>
                    </>
                )}

                {step === "accounts" && startedAtAccounts && !offered && error && !busy && !pending && (
                    <ModalFooter>
                        {connection?.kind === "web" && <button type="button" className="btn btn-ghost" onClick={() => ui.open({ kind: "webSetup", connectionId: connection.id })}>Zugangsdaten ändern</button>}
                        <Button onClick={() => void run(() => loadAccounts({}))}>Noch einmal abrufen</Button>
                    </ModalFooter>
                )}

                {step === "accounts" && offered && (
                    <>
                        {offered.length === 0 && (
                            <>
                                <Hint>Die Bank hat keine Konten gemeldet.</Hint>
                                <ModalFooter>
                                    <Button busy={busy && !pending} disabled={!!pending} onClick={() => void (startedAtAccounts ? run(() => loadAccounts({})) : fetchAccounts())}>Noch einmal abrufen</Button>
                                </ModalFooter>
                            </>
                        )}
                        {offered.length > 0 && (
                            <div className="kind-list bank-offer">
                                {offered.map((a) => (
                                    <label key={a.externalId} className={`bank-item ${canPick(a) ? "" : "disabled"}`}>
                                        <input type="checkbox" disabled={!canPick(a)} checked={picked.has(a.externalId)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(a.externalId); else n.delete(a.externalId); return n; })} />
                                        <span>
                                            <b>{a.name}</b>
                                            <small>{[(a.kind === "credit_card" && a.cardNumber ? groupCardNumber(a.cardNumber) : a.iban && groupIban(a.iban)) || a.externalId, a.owner, a.noAccess ? "schon in MBM, dir fehlt der Zugriff" : a.accountId ? "schon in MBM – wird verknüpft" : a.supported && a.heldBy !== null ? `schon über „${a.heldBy}“ in MBM` : a.supported && a.ignored ? "bisher nicht übernommen" : null, a.supported ? null : !isEuro(a.currency) ? `${a.currency}: MBM führt nur Konten in Euro` : `${KIND_NAME[a.kind] ?? "Kontoart"}: kann MBM noch nicht übernehmen`].filter(Boolean).join(" · ")}</small>
                                        </span>
                                    </label>
                                ))}
                            </div>
                        )}
                        {offered.some((a) => a.supported && a.heldBy !== null) && <Hint>Ein Konto läuft immer über genau einen Bankzugang: Abruf und Überweisungen gehen über den, der es schon hat.</Hint>}
                        <Field id="bs-group" label="Gruppe für neue Konten">
                            <Picker
                                items={groupItems}
                                value={group || "top"}
                                onPick={(v) => setGroup(v === "top" ? "" : v)}
                                placeholder="Gruppe suchen …"
                                trigger={<PickerButton id="bs-group" set={!!groupItem} icon={groupItem?.icon ?? <Ic icon={Folder} size={14} />}>{groupItem ? groupItem.label : "Oberste Ebene"}</PickerButton>}
                            />
                        </Field>
                        <ModalFooter>
                            <Button className="btn-primary" icon={Check} busy={busy} disabled={picked.size === 0} onClick={() => void importAccounts()}>
                                {picked.size === 1 ? "Konto übernehmen" : `${picked.size} Konten übernehmen`}
                            </Button>
                        </ModalFooter>
                    </>
                )}
            </div>
        </Modal>
    );
}
