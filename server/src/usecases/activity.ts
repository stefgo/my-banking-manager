// Use cases of the activity log itself: how long it keeps its entries (plans/protokoll-umsatzaenderungen.md).

import { retentionLabel, type ActivityRetention } from "@mbm/shared";
import { pruneActivity } from "../services/activitylog.js";
import type { Change } from "../services/change.js";
import { getInstanceSetting, setInstanceSetting } from "../services/instancesettings.js";

/** Sets the retention for everybody; older entries go at once. The entry of this change stays. */
export function setRetention(c: Change, retention: ActivityRetention, now: Date) {
    const before = getInstanceSetting(c.db, "activityRetention");
    if (before !== retention) {
        setInstanceSetting(c.db, "activityRetention", retention);
        const removed = pruneActivity(c.db, now);
        c.log("activity_retention", null, `${retentionLabel(before)} → ${retentionLabel(retention)}${removed ? `, ${removed} ${removed === 1 ? "Eintrag" : "Einträge"} entfernt` : ""}`);
    }
    return { retention };
}
