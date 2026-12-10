import { useRef } from "react";
import { REMITTANCE_LINE_MAX, REMITTANCE_LINES, wrapRemittance } from "@mbm/shared";
import { fieldProps } from "../../lib/fields";

/**
 * The remittance information in four lines of 35 characters, written like on paper: Enter starts
 * the next line, typing past a full line carries the word over, pasted text is spread over the
 * lines. The bank gets the lines joined with a space; SEPA has no line breaks.
 */
export function RemittanceLines({ lines, error, hasHint, onChange }: { lines: string[]; error?: string; hasHint: boolean; onChange: (lines: string[]) => void }) {
    const refs = useRef<(HTMLInputElement | null)[]>([]);
    const max = REMITTANCE_LINE_MAX;
    const last = REMITTANCE_LINES - 1;
    const focusAt = (i: number, pos: number | "end") =>
        requestAnimationFrame(() => {
            const el = refs.current[i];
            if (!el) return;
            el.focus();
            const p = pos === "end" ? el.value.length : Math.min(pos, el.value.length);
            el.setSelectionRange(p, p);
        });
    /** Lines from `i` on replaced by `tail`; empty lines go first when it does not fit. */
    const replaceFrom = (i: number, tail: string[]): string[] => {
        const room = REMITTANCE_LINES - i;
        let t = tail;
        for (let k = t.length - 1; t.length > room && k >= 0; k--) if (!t[k]!.trim()) t = t.filter((_, n) => n !== k);
        // Still too long: the rest stays in the last line, where the check flags it
        if (t.length > room) t = [...t.slice(0, room - 1), t.slice(room - 1).join(" ")];
        const next = [...lines.slice(0, i), ...t];
        while (next.length < REMITTANCE_LINES) next.push("");
        return next;
    };

    const change = (i: number, e: React.ChangeEvent<HTMLInputElement>) => {
        const v = e.target.value;
        if (v.length <= max) {
            onChange(lines.map((l, n) => (n === i ? v : l)));
            return;
        }
        // Typed past the end of a full line: the word goes on in the next line, if that is empty
        const atEnd = e.target.selectionStart === v.length;
        if (!atEnd || i === last || lines[i + 1]!.trim()) return;
        const cut = v.lastIndexOf(" ", max);
        const at = cut > 0 ? cut : max;
        onChange(lines.map((l, n) => (n === i ? v.slice(0, at).trimEnd() : n === i + 1 ? v.slice(at).trimStart() : l)));
        focusAt(i + 1, "end");
    };

    const paste = (i: number, e: React.ClipboardEvent<HTMLInputElement>) => {
        const el = e.currentTarget;
        const pasted = e.clipboardData.getData("text");
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? start;
        const merged = el.value.slice(0, start) + pasted + el.value.slice(end);
        if (!/[\r\n]/.test(pasted) && merged.length <= max) return;
        e.preventDefault();
        const wrapped = wrapRemittance(merged);
        const next = replaceFrom(i, [...wrapped, ...lines.slice(i + 1)]);
        onChange(next);
        focusAt(Math.min(i + Math.max(wrapped.length - 1, 0), last), "end");
    };

    const key = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        const el = e.currentTarget;
        const pos = el.selectionStart ?? 0;
        const collapsed = pos === el.selectionEnd;
        if (e.key === "Enter" && i < last) {
            // Like a text editor: the line breaks at the caret if there is a free line left
            e.preventDefault();
            if (collapsed && !lines[last]!.trim()) {
                onChange([...lines.slice(0, i), el.value.slice(0, pos), el.value.slice(pos), ...lines.slice(i + 1, last)]);
                focusAt(i + 1, 0);
            } else focusAt(i + 1, "end");
        } else if (e.key === "Backspace" && i > 0 && collapsed && pos === 0) {
            // At the start of a line: joins it to the one above if both fit in one line
            e.preventDefault();
            const prev = lines[i - 1]!;
            if (prev.length + el.value.length <= max) {
                onChange([...lines.slice(0, i - 1), prev + el.value, ...lines.slice(i + 1), ""]);
                focusAt(i - 1, prev.length);
            } else focusAt(i - 1, "end");
        } else if (e.key === "ArrowUp" && i > 0) {
            e.preventDefault();
            focusAt(i - 1, pos);
        } else if (e.key === "ArrowDown" && i < last) {
            e.preventDefault();
            focusAt(i + 1, pos);
        }
    };

    return (
        <div className={`rem-lines ${error ? "bad" : ""}`} role="group" aria-label="Verwendungszweck">
            {lines.map((l, i) => (
                <div key={i} className="rem-line">
                    <input
                        ref={(el) => {
                            refs.current[i] = el;
                        }}
                        className="rem-in mono"
                        placeholder={i === 0 ? "optional" : undefined}
                        autoComplete="off"
                        aria-label={i === 0 ? undefined : `Verwendungszweck, Zeile ${i + 1}`}
                        value={l}
                        onChange={(e) => change(i, e)}
                        onPaste={(e) => paste(i, e)}
                        onKeyDown={(e) => key(i, e)}
                        {...(i === 0 ? fieldProps("tr-purpose", error, hasHint) : { "aria-invalid": l.trim().length > max ? (true as const) : undefined })}
                    />
                    {l.length >= max - 5 && (
                        <span className={`rem-count ${l.length > max ? "bad" : ""}`} aria-hidden="true">
                            {l.length}/{max}
                        </span>
                    )}
                </div>
            ))}
        </div>
    );
}
