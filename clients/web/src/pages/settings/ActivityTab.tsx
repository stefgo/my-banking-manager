import { ACTIVITY_RETENTION_MONTHS, activityLabel, retentionLabel, routes, type ActivityRetention } from "@mbm/shared";
import { useIsAdmin } from "../../lib/rights";
import { call } from "../../lib/api";
import { accountText } from "../../lib/activity";
import { dateTime, plural } from "../../lib/format";
import { invalidate, useAction, useActivity, useActivitySettings } from "../../lib/queries";
import { ui } from "../../lib/ui";
import { ActivityRefs } from "../../components/Activity";
import { Select } from "../../components/Select";
import { Loaded } from "../../components/Loaded";

const RETENTIONS: ActivityRetention[] = [...ACTIVITY_RETENTION_MONTHS, null];
const key = (r: ActivityRetention) => (r === null ? "all" : String(r));
const fromKey = (k: string): ActivityRetention => (k === "all" ? null : (Number(k) as ActivityRetention));

/** How long the log keeps its entries, for everybody; shorter removes entries, after the password. */
function Retention() {
    const settings = useActivitySettings();
    const action = useAction();
    const current = settings.data?.retention;
    const change = async (next: ActivityRetention) => {
        if (current === undefined || next === current) return;
        const preview = next === null ? { removed: 0 } : await action.run(() => call(routes.activityRetentionPreview, { query: { months: next } }));
        if (!preview) return;
        ui.confirmSecret({
            secret: "password",
            title: "Aufbewahrung des Protokolls ändern?",
            text:
                `Das Protokoll behält seine Einträge dann ${next === null ? "unbegrenzt" : retentionLabel(next)}, für alle Benutzer.` +
                (preview.removed ? ` ${plural(preview.removed, "älterer Eintrag wird", "ältere Einträge werden")} sofort gelöscht. Das lässt sich nicht rückgängig machen.` : ""),
            confirm: preview.removed ? "Ändern und löschen" : "Ändern",
            danger: preview.removed > 0,
            run: async (proof) => {
                await call(routes.setActivitySettings, { body: { retention: next, ...proof } });
                invalidate("activity");
            },
            onDone: () => ui.toast("Aufbewahrung geändert"),
        });
    };
    return (
        <div className="act-retention">
            <label htmlFor="activity-retention" className="muted small">Einträge aufbewahren</label>
            <Select
                id="activity-retention"
                ariaLabel="Einträge aufbewahren"
                small
                value={current === undefined ? "all" : key(current)}
                disabled={current === undefined || action.pending}
                options={RETENTIONS.map((r) => ({ value: key(r), label: r === null ? "Unbegrenzt" : retentionLabel(r) }))}
                onChange={(k) => void change(fromKey(k))}
            />
        </div>
    );
}

/** The activity log: who did what when, and for bookings and imports what changed, with a link to them. */
export function ActivityTab() {
    const activity = useActivity();
    const admin = useIsAdmin();
    const entries = activity.data ?? [];
    return (
        <section className="panel" aria-label="Aktivitätsprotokoll">
            <div className="panel-head">
                <h3>Einträge</h3>
                {admin && <Retention />}
            </div>
            <Loaded of={[activity]} what="Einträge" rows={6} plain />
            <div className="row-list">
                {entries.map((e) => (
                    <div className="row-item act-entry" key={e.id}>
                        <span>
                            <b>{activityLabel(e.action)}{e.target ? ` · ${accountText({ name: e.target, ident: e.targetIdent })}` : ""}</b>
                            <small>{dateTime(e.createdAt)} · {e.userName ?? (e.action === "login_failed" ? "Unbekannt" : "System")}{e.details ? ` · ${e.details}` : ""}</small>
                            <ActivityRefs entry={e} />
                        </span>
                        <span />
                    </div>
                ))}
            </div>
        </section>
    );
}
