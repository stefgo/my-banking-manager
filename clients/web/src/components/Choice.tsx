import type { ReactNode } from "react";
import { RadioGroup } from "radix-ui";

/**
 * A list to pick exactly one from: each entry with a round mark, a title and a line of text. Tab
 * enters the list at the chosen entry, the arrow keys move and pick, as with radio buttons. Lists
 * that pick several keep their check boxes.
 */
export function ChoiceList<T extends string>({
    label,
    value,
    onChange,
    className = "",
    children,
    ...rest
}: {
    label: string;
    value: T | null;
    onChange: (value: T) => void;
    className?: string;
    children: ReactNode;
    id?: string;
    "aria-describedby"?: string;
}) {
    return (
        <RadioGroup.Root {...rest} className={`kind-list ${className}`} aria-label={label} value={value ?? ""} onValueChange={(v) => onChange(v as T)}>
            {children}
        </RadioGroup.Root>
    );
}

/**
 * One entry of a `ChoiceList`. `text` is the line below the title (`textId` names it, e.g. for
 * `aria-describedby`), `children` follow it, `end` stands on the right (an amount, a badge).
 */
export function ChoiceItem({
    value,
    title,
    text,
    textId,
    end,
    disabled,
    children,
    ...aria
}: {
    value: string;
    title: ReactNode;
    text?: ReactNode;
    textId?: string;
    end?: ReactNode;
    disabled?: boolean;
    children?: ReactNode;
    "aria-label"?: string;
    "aria-describedby"?: string;
}) {
    return (
        <RadioGroup.Item value={value} disabled={disabled} className="bank-item choice" {...aria}>
            <span className="choice-mark" aria-hidden="true" />
            <span>
                <b>{title}</b>
                {text !== undefined && <small id={textId}>{text}</small>}
                {children}
            </span>
            {end ?? <span />}
        </RadioGroup.Item>
    );
}
