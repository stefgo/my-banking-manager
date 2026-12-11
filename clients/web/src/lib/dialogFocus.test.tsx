import { afterEach, describe, expect, it } from "vitest";
import { noteFocusOrigin, ui } from "./ui";

/** Two timeouts: the return waits for React and Radix to finish closing. */
const settle = () => new Promise((r) => setTimeout(() => setTimeout(r, 0), 0));

function button(name: string): HTMLButtonElement {
    const b = document.createElement("button");
    b.textContent = name;
    document.body.append(b);
    return b;
}

afterEach(() => {
    ui.close();
    document.body.innerHTML = "";
});

describe("focus after a dialog", () => {
    it("goes back to where it was when the dialog opened", async () => {
        const b = button("Suchen");
        b.focus();
        ui.open({ kind: "palette" });
        b.blur(); // the dialog takes the focus
        ui.close();
        await settle();
        expect(document.activeElement).toBe(b);
    });

    it("stays where the dialog's action put it", async () => {
        const b = button("Suchen");
        const other = button("Umbenennen");
        b.focus();
        ui.open({ kind: "palette" });
        ui.close();
        other.focus();
        await settle();
        expect(document.activeElement).toBe(other);
    });

    it("waits until the last of several dialogs closed", async () => {
        const b = button("Suchen");
        b.focus();
        ui.open({ kind: "palette" });
        b.blur();
        ui.open({ kind: "help" });
        expect(document.activeElement).toBe(document.body);
        ui.close();
        await settle();
        expect(document.activeElement).toBe(b);
    });

    it("goes to the trigger of the menu whose entry opened the dialog", async () => {
        const trigger = button("…");
        noteFocusOrigin(trigger);
        ui.open({ kind: "help" });
        ui.close();
        await settle();
        expect(document.activeElement).toBe(trigger);
    });

    it("forgets a menu entry that opened no dialog", async () => {
        const trigger = button("…");
        noteFocusOrigin(trigger);
        const before = Date.now;
        Date.now = () => before() + 5000;
        try {
            ui.open({ kind: "help" });
            ui.close();
            await settle();
            expect(document.activeElement).toBe(document.body);
        } finally {
            Date.now = before;
        }
    });

    it("skips an element that is gone", async () => {
        const b = button("Suchen");
        b.focus();
        ui.open({ kind: "palette" });
        b.remove();
        ui.close();
        await settle();
        expect(document.activeElement).toBe(document.body);
    });
});
