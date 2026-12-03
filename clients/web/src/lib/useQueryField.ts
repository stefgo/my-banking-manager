// A search field with the syntax of the transaction list that filters in the client: the text,
// what it reads, and the query in effect. An invalid search leaves the last valid one in effect,
// as in the transaction list. The text stays in memory only: it often holds bank data.

import { useDeferredValue, useMemo, useRef, useState } from "react";
import type { TxQueryNode, TxQueryResult } from "@mbm/shared";
import { parseQueryFor, type QueryMode } from "./queryMode";
import { useSuggest } from "./useSuggest";

export interface QueryField {
    mode: QueryMode;
    text: string;
    setText: (text: string) => void;
    /** What the text as typed reads; its error shows under the field. */
    parsed: TxQueryResult;
    /** The query in effect: that of the last valid text, null for none. */
    query: TxQueryNode | null;
    /** Whether a query is in effect, for the text of an empty list. */
    active: boolean;
    inputRef: React.RefObject<HTMLInputElement | null>;
    hints: ReturnType<typeof useSuggest>;
}

export function useQueryField(mode: QueryMode): QueryField {
    const [text, setText] = useState("");
    const inputRef = useRef<HTMLInputElement | null>(null);
    const hints = useSuggest({ value: text, onChange: setText, inputRef, mode });
    const typed = useDeferredValue(text);
    const parsed = useMemo(() => parseQueryFor(mode, typed), [mode, typed]);
    const [validText, setValidText] = useState("");
    if (parsed.ok && validText !== typed) setValidText(typed);
    const valid = useMemo(() => parseQueryFor(mode, validText), [mode, validText]);
    const query = valid.ok ? valid.query : null;
    return { mode, text, setText, parsed, query, active: query !== null, inputRef, hints };
}
