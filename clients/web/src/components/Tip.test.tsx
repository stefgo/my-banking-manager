import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Tip, TipProvider } from "./Tip";

function Buttons() {
    return (
        <TipProvider>
            <div>
                <button type="button">Vorher</button>
                <Tip label="Beträge ausblenden" keys="privacy">
                    <button type="button" aria-label="Beträge ausblenden">
                        o
                    </button>
                </Tip>
            </div>
        </TipProvider>
    );
}

// Whether a focus the app sets after a click stays without a tip depends on :focus-visible, which
// jsdom does not tell apart from :focus; the browser check covers it
describe("Tip", () => {
    it("names the button on keyboard focus, with its shortcut", async () => {
        const user = userEvent.setup();
        render(<Buttons />);
        await user.tab();
        await user.tab();
        const tip = await screen.findByRole("tooltip");
        expect(tip.textContent).toBe("Beträge ausblendenH");
        // The button keeps its own name
        expect(document.activeElement).toBe(screen.getByRole("button", { name: "Beträge ausblenden" }));
    });

    it("stays hidden when a click focuses the button", async () => {
        const user = userEvent.setup();
        render(<Buttons />);
        await user.click(screen.getByRole("button", { name: "Beträge ausblenden" }));
        expect(screen.queryByRole("tooltip")).toBeNull();
    });
});
