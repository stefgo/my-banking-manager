import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Select } from "./Select";

function Rhythm() {
    const [value, setValue] = useState("month");
    return (
        <label>
            <span>Turnus</span>
            <Select
                value={value}
                options={[
                    { value: "week", label: "wöchentlich" },
                    { value: "month", label: "monatlich" },
                    { group: "Seltener", options: [{ value: "quarter", label: "vierteljährlich" }, { value: "year", label: "jährlich", disabled: true }] },
                ]}
                onChange={setValue}
            />
        </label>
    );
}

describe("Select", () => {
    it("takes its name from the label and shows the current choice", () => {
        render(<Rhythm />);
        expect(screen.getByRole("combobox", { name: "Turnus" }).textContent).toBe("monatlich");
    });

    it("picks with the keyboard, in groups too", async () => {
        const user = userEvent.setup();
        render(<Rhythm />);
        const field = screen.getByRole("combobox", { name: "Turnus" });
        field.focus();
        await user.keyboard("{Enter}");
        expect(screen.getByRole("listbox")).toBeTruthy();
        expect(screen.getByRole("group").textContent).toContain("Seltener");
        // The current choice is checked, a disabled one cannot be taken
        expect(screen.getByRole("option", { name: "monatlich" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByRole("option", { name: "jährlich" }).getAttribute("data-disabled")).not.toBeNull();
        await user.keyboard("{ArrowDown}{Enter}");
        expect(field.textContent).toBe("vierteljährlich");
    });

    it("jumps to an option by its first letter, as the browser's field does", async () => {
        const user = userEvent.setup();
        render(<Rhythm />);
        const field = screen.getByRole("combobox", { name: "Turnus" });
        field.focus();
        await user.keyboard("w");
        expect(field.textContent).toBe("wöchentlich");
    });
});
