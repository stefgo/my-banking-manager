import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Status } from "./Status";

describe("Status", () => {
    it("reads as its text only, the dot carries the tone for the eye", () => {
        const { container } = render(<Status tone="warn">Mehrdeutig · 2</Status>);
        const st = container.firstElementChild!;
        expect(st.textContent).toBe("Mehrdeutig · 2");
        expect(st.classList.contains("warn")).toBe(true);
        expect(st.querySelector(".st-dot")?.getAttribute("aria-hidden")).toBe("true");
    });
});
