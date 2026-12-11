import type { HTMLAttributes, ReactElement, Ref } from "react";
import { Tooltip } from "radix-ui";
import { keysOf, type KeyId } from "../lib/keys";
import { Kbd } from "./common";

/**
 * The name of a button without text, shown on hover and on keyboard focus, with its shortcut (an id
 * from `KEYS`, or keys that only work in one place, such as Esc in a search field). Not on touch,
 * and not when a click or a closing menu puts the focus back on the button. The button keeps its
 * own `aria-label`. Needs `TipProvider` above it. Further props and the ref reach the button, so a
 * Tip can itself be the `asChild` child of a menu or popover trigger.
 */
export function Tip({ label, keys, side = "top", children, ...rest }: TipProps) {
    return (
        <Tooltip.Root>
            <Tooltip.Trigger
                {...rest}
                asChild
                // Radix opens on every focus that does not follow a click on the button itself. A focus
                // the app sets after a click elsewhere (a closing menu, the sidebar switching to the
                // rail) has no focus ring; preventing the event keeps the tip closed then
                onFocus={(e) => {
                    rest.onFocus?.(e);
                    if (!focusVisible(e.currentTarget)) e.preventDefault();
                }}
            >
                {children}
            </Tooltip.Trigger>
            <Tooltip.Portal>
                <Tooltip.Content className="tip" side={side} sideOffset={6} collisionPadding={8}>
                    {label}
                    {keys && (
                        <span className="tip-keys">
                            {(typeof keys === "string" ? keysOf(keys) : keys).map((k) => (
                                <Kbd key={k}>{k}</Kbd>
                            ))}
                        </span>
                    )}
                </Tooltip.Content>
            </Tooltip.Portal>
        </Tooltip.Root>
    );
}

type TipProps = Omit<HTMLAttributes<HTMLButtonElement>, "children"> & {
    label: string;
    keys?: KeyId | readonly string[];
    side?: "top" | "right" | "bottom" | "left";
    children: ReactElement;
    ref?: Ref<HTMLButtonElement>;
};

/** One delay for all tips: the first waits, the next ones along a toolbar follow at once. */
export function TipProvider({ children }: { children: ReactElement }) {
    return (
        <Tooltip.Provider delayDuration={450} skipDelayDuration={300}>
            {children}
        </Tooltip.Provider>
    );
}

function focusVisible(el: HTMLElement): boolean {
    try {
        return el.matches(":focus-visible");
    } catch {
        return true;
    }
}
