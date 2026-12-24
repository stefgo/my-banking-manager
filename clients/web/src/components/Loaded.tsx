// The one way a list, card or page shows that its data is on the way or did not come. "Nothing there"
// is said only once the server has answered.

import type { ReactNode } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";
import { errorText } from "../lib/api";
import { Button, Empty } from "./common";
import { Ic } from "./icons";
import { SkeletonRows } from "./Skeleton";

/** What a query tells about its first load; refetches that fail keep the old data. */
export interface LoadState {
    data: unknown;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
}

/** Data that did not come, with a retry; `compact` as one line for cards and small sections. */
export function LoadFailed({ what, of, compact = false }: { what: string; of: LoadState[]; compact?: boolean }) {
    const failed = of.filter((q) => q.isError);
    const retry = () => failed.forEach((q) => void q.refetch());
    if (compact) {
        return (
            <p className="load-failed" role="alert">
                <Ic icon={AlertTriangle} size={14} />
                <span>{what} nicht geladen.</span>
                <button type="button" className="link" onClick={retry}>
                    Erneut versuchen
                </button>
            </p>
        );
    }
    return (
        <div role="alert">
            <Empty
                icon={AlertTriangle}
                title={`${what} nicht geladen`}
                text={failed[0] && errorText(failed[0].error)}
                action={
                    <Button icon={RotateCw} iconSize={14} onClick={retry}>
                        Erneut versuchen
                    </Button>
                }
            />
        </div>
    );
}

/** The children once every query has data; until then placeholders, or what failed. */
export function Loaded({
    of,
    what,
    rows,
    plain,
    compact,
    skeleton,
    children,
}: {
    of: LoadState[];
    what: string;
    rows?: number;
    plain?: boolean;
    compact?: boolean;
    /** In place of the rows. */
    skeleton?: ReactNode;
    children?: ReactNode;
}) {
    const missing = of.filter((q) => q.data === undefined);
    if (missing.some((q) => q.isError)) return <LoadFailed what={what} of={missing} compact={compact} />;
    if (missing.length > 0) return skeleton ?? <SkeletonRows rows={rows} plain={plain} />;
    return children;
}
