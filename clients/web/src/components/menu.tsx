// Menus of rows and buttons (right click, "…") and the inline rename field, as the trees, lists and
// pages use them.

import { useRef, useState, type ReactNode } from "react";
import { ContextMenu, DropdownMenu } from "radix-ui";
import { Check, ChevronRight, MoreHorizontal } from "lucide-react";
import type { MenuEntry } from "../lib/menus";
import { noteFocusOrigin, ui } from "../lib/ui";
import { Ic } from "./icons";
import { Tip } from "./Tip";

/**
 * After an entry ran, the menu must not hand the focus back to its trigger: Radix does that
 * asynchronously on close and would steal it from what the entry opened (e.g. the rename input,
 * which then blurs and closes at once).
 */
function useKeepFocusAfterSelect() {
    const selected = useRef(false);
    return {
        onSelected: () => {
            selected.current = true;
        },
        onCloseAutoFocus: (e: Event) => {
            if (selected.current) e.preventDefault();
            selected.current = false;
        },
    };
}

/** The button that opened the menu holding `item`; none for a context menu. */
function menuTrigger(item: HTMLElement): HTMLElement | null {
    const id = item.closest("[role='menu']")?.id;
    return id ? document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`) : null;
}

function Items({ M, items, onSelected }: { M: typeof ContextMenu | typeof DropdownMenu; items: MenuEntry[]; onSelected: () => void }) {
    return (
        <>
            {items.map((it, i) =>
                it.separator ? (
                    <M.Separator key={i} />
                ) : it.items ? (
                    // A submenu: opens to the side on hover, click or the arrow key
                    <M.Sub key={i}>
                        <M.SubTrigger disabled={it.disabled}>
                            {it.icon && <Ic icon={it.icon} size={15} />}
                            {it.label}
                            <span className="menu-sub" aria-hidden="true">
                                <Ic icon={ChevronRight} size={14} />
                            </span>
                        </M.SubTrigger>
                        <M.Portal>
                            <M.SubContent className="menu-content" sideOffset={4} alignOffset={-6}>
                                <Items M={M} items={it.items} onSelected={onSelected} />
                            </M.SubContent>
                        </M.Portal>
                    </M.Sub>
                ) : (
                    <M.Item
                        key={i}
                        className={it.danger ? "danger" : ""}
                        disabled={it.disabled}
                        onSelect={(e) => {
                            // A switch (Verlauf, Infos) opens nothing: the focus goes back to the trigger
                            if (it.checked === undefined) onSelected();
                            noteFocusOrigin(menuTrigger(e.currentTarget as HTMLElement));
                            setTimeout(() => it.run?.(), 0);
                        }}
                    >
                        {it.checked !== undefined ? <Ic icon={Check} size={15} style={it.checked ? undefined : { visibility: "hidden" }} /> : it.icon && <Ic icon={it.icon} size={15} />}
                        {it.label}
                    </M.Item>
                ),
            )}
        </>
    );
}

/** Wraps a row: right click opens the menu. */
export function WithContextMenu({ items, children }: { items: MenuEntry[]; children: ReactNode }) {
    const focus = useKeepFocusAfterSelect();
    if (!items.length) return children;
    return (
        <ContextMenu.Root modal={false}>
            <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
            <ContextMenu.Portal>
                <ContextMenu.Content className="menu-content" onCloseAutoFocus={focus.onCloseAutoFocus}>
                    <Items M={ContextMenu} items={items} onSelected={focus.onSelected} />
                </ContextMenu.Content>
            </ContextMenu.Portal>
        </ContextMenu.Root>
    );
}

/** A menu behind "…", nothing without entries; `children` replace the dots with a visible label, which then names the button. */
export function MenuButton({ items, label = "Aktionen", className = "mini", tabIndex, children }: { items: MenuEntry[]; label?: string; className?: string; tabIndex?: number; children?: ReactNode }) {
    const focus = useKeepFocusAfterSelect();
    if (!items.length) return null;
    return (
        <DropdownMenu.Root modal={false}>
            {children ? (
                <DropdownMenu.Trigger className={className} tabIndex={tabIndex}>
                    {children}
                </DropdownMenu.Trigger>
            ) : (
                <Tip label={label}>
                    <DropdownMenu.Trigger className={className} aria-label={label} tabIndex={tabIndex}>
                        <Ic icon={MoreHorizontal} size={16} />
                    </DropdownMenu.Trigger>
                </Tip>
            )}
            <DropdownMenu.Portal>
                <DropdownMenu.Content className="menu-content" align={children ? "start" : "end"} sideOffset={4} onCloseAutoFocus={focus.onCloseAutoFocus}>
                    <Items M={DropdownMenu} items={items} onSelected={focus.onSelected} />
                </DropdownMenu.Content>
            </DropdownMenu.Portal>
        </DropdownMenu.Root>
    );
}

/** `onDone` ends the renaming; by default the one of the trees. */
export function RenameInput({ value, onSave, onDone = () => ui.setRenaming(null) }: { value: string; onSave: (name: string) => void; onDone?: () => void }) {
    const [v, setV] = useState(value);
    const done = (save: boolean) => {
        onDone();
        if (save && v.trim() && v.trim() !== value) onSave(v.trim());
    };
    return (
        <input
            className="rename"
            value={v}
            aria-label="Name"
            autoFocus
            onFocus={(e) => e.target.select()}
            onChange={(e) => setV(e.target.value)}
            onBlur={() => done(true)}
            onKeyDown={(e) => {
                if (e.key === "Enter") done(true);
                if (e.key === "Escape") done(false);
            }}
        />
    );
}
