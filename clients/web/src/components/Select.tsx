import { Select as RSelect } from "radix-ui";
import { Check, ChevronDown } from "lucide-react";
import { cspNonce } from "../lib/nonce";
import { Ic } from "./icons";

export interface SelectOption<T extends string> {
    value: T;
    label: string;
    disabled?: boolean;
}

/** An option, or a titled group of them (like `<optgroup>`). */
export type SelectEntry<T extends string> = SelectOption<T> | { group: string; options: SelectOption<T>[] };

/**
 * A fixed list in a form field: looks like the inputs beside it, with the chevron of the pickers;
 * the list looks like the menus. Keys as in the browser's field: arrows, Enter, the first letter.
 * Inside a `<label>` the field takes its name from it, otherwise from `ariaLabel`.
 */
export function Select<T extends string>({
    value,
    options,
    onChange,
    id,
    ariaLabel,
    small = false,
    disabled = false,
    className = "",
    ...aria
}: {
    value: T;
    options: SelectEntry<T>[];
    onChange: (value: T) => void;
    id?: string;
    ariaLabel?: string;
    /** The height of `.inp-sm`, for rows of small fields. */
    small?: boolean;
    disabled?: boolean;
    /** As `fieldProps` gives them. */
    "aria-invalid"?: boolean;
    "aria-describedby"?: string;
    className?: string;
}) {
    return (
        <RSelect.Root value={value} onValueChange={(v) => onChange(v as T)} disabled={disabled}>
            <RSelect.Trigger id={id} aria-label={ariaLabel} {...aria} className={`inp select ${small ? "inp-sm" : ""} ${className}`}>
                <RSelect.Value />
                <RSelect.Icon className="select-chev">
                    <Ic icon={ChevronDown} size={14} />
                </RSelect.Icon>
            </RSelect.Trigger>
            <RSelect.Portal>
                <RSelect.Content className="menu-content select-content" position="popper" side="bottom" align="start" sideOffset={6} collisionPadding={12}>
                    <RSelect.Viewport nonce={cspNonce()}>
                        {options.map((e, i) =>
                            "group" in e ? (
                                <RSelect.Group key={`group:${e.group}`}>
                                    {i > 0 && <RSelect.Separator className="select-sep" />}
                                    <RSelect.Label className="menu-label">{e.group}</RSelect.Label>
                                    {e.options.map(item)}
                                </RSelect.Group>
                            ) : (
                                item(e)
                            ),
                        )}
                    </RSelect.Viewport>
                </RSelect.Content>
            </RSelect.Portal>
        </RSelect.Root>
    );
}

function item<T extends string>(o: SelectOption<T>) {
    return (
        <RSelect.Item key={o.value} value={o.value} disabled={o.disabled} className="select-item">
            <RSelect.ItemText>{o.label}</RSelect.ItemText>
            <RSelect.ItemIndicator className="menu-check">
                <Ic icon={Check} size={15} />
            </RSelect.ItemIndicator>
        </RSelect.Item>
    );
}
