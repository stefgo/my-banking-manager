import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ChoiceItem, ChoiceList } from "./Choice";

function Mode({ initial = null }: { initial?: "keep" | "delete" | "move" | null }) {
    const [mode, setMode] = useState<"keep" | "delete" | "move" | null>(initial);
    return (
        <>
            <button type="button">Davor</button>
            <ChoiceList label="Was mit dem Konto geschieht" value={mode} onChange={setMode}>
                <ChoiceItem value="keep" title="Behalten" text="Das Konto bleibt" />
                <ChoiceItem value="move" title="Verschieben" disabled />
                <ChoiceItem value="delete" title="Löschen" text="Mit allen Umsätzen" />
            </ChoiceList>
            <button type="button">Danach</button>
        </>
    );
}

const checked = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}`) }).getAttribute("aria-checked");

describe("ChoiceList", () => {
    it("is a named group of radios, nothing checked at first", () => {
        render(<Mode />);
        expect(screen.getByRole("radiogroup", { name: "Was mit dem Konto geschieht" })).toBeTruthy();
        expect(screen.getAllByRole("radio")).toHaveLength(3);
        expect(checked("Behalten")).toBe("false");
        expect(checked("Löschen")).toBe("false");
    });

    it("picks by click", async () => {
        const user = userEvent.setup();
        render(<Mode />);
        await user.click(screen.getByRole("radio", { name: /^Löschen/ }));
        expect(checked("Löschen")).toBe("true");
        expect(checked("Behalten")).toBe("false");
    });

    it("is one tab stop at the chosen entry, the arrow keys move and pick, past disabled ones", async () => {
        const user = userEvent.setup();
        render(<Mode initial="keep" />);
        screen.getByRole("button", { name: "Davor" }).focus();
        await user.tab();
        expect(document.activeElement).toBe(screen.getByRole("radio", { name: /^Behalten/ }));
        // Radix moves the focus a moment after the key goes down and picks while it is held; in a
        // browser the key comes up later than here, so hold it.
        await user.keyboard("{ArrowDown>}");
        await new Promise((r) => setTimeout(r, 0));
        await user.keyboard("{/ArrowDown}");
        expect(document.activeElement).toBe(screen.getByRole("radio", { name: /^Löschen/ }));
        expect(checked("Löschen")).toBe("true");
        await user.tab();
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "Danach" }));
    });
});
