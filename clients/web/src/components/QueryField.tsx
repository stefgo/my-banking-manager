import { Search, X } from "lucide-react";
import type { QueryField as Field } from "../lib/useQueryField";
import { Ic } from "./icons";
import { QueryHelp } from "./QueryHelp";
import { SuggestList } from "./SuggestList";
import { Tip } from "./Tip";

/**
 * Search field with the syntax of the transaction list (lib/useQueryField.ts): help, suggestions
 * while typing and the hint for an invalid search. Esc closes the suggestions first, then clears.
 */
export function QueryField({ field, label, placeholder, errorId }: { field: Field; label: string; placeholder: string; errorId: string }) {
    const { text, setText, parsed, inputRef, hints } = field;
    return (
        <>
            <label className="search">
                <Ic icon={Search} />
                <input
                    type="search"
                    placeholder={placeholder}
                    aria-label={label}
                    aria-invalid={!parsed.ok}
                    aria-describedby={parsed.ok ? undefined : errorId}
                    autoComplete="off"
                    spellCheck={false}
                    value={text}
                    ref={inputRef}
                    {...hints.inputProps}
                    onChange={(e) => {
                        setText(e.target.value);
                        hints.onInput();
                    }}
                    onKeyDown={(e) => {
                        if (hints.onKeyDown(e)) return;
                        if (e.key === "Escape" && text) setText("");
                    }}
                />
                {text && (
                    <Tip label="Suche leeren" keys={["Esc"]}>
                        <button
                            type="button"
                            className="search-clear"
                            aria-label="Suche leeren"
                            onClick={() => {
                                setText("");
                                inputRef.current?.focus();
                            }}
                        >
                            <Ic icon={X} size={15} strokeWidth={2.2} />
                        </button>
                    </Tip>
                )}
                <QueryHelp mode={field.mode} />
                <SuggestList list={hints.list} />
            </label>
            {!parsed.ok && (
                <p id={errorId} className="hint bad" role="status">
                    {parsed.error} – die Liste zeigt das letzte gültige Ergebnis.
                </p>
            )}
        </>
    );
}
