import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Loaded, type LoadState } from "./Loaded";

const query = (over: Partial<LoadState>): LoadState => ({ data: undefined, isError: false, error: null, refetch: vi.fn(), ...over });

describe("Loaded", () => {
    it("shows placeholders until every query has data", () => {
        render(<Loaded of={[query({ data: [] }), query({})]} what="Regeln">Noch keine Regeln</Loaded>);
        expect(screen.getByRole("status")).toBeTruthy();
        expect(screen.queryByText("Noch keine Regeln")).toBeNull();
    });

    it("shows its children once the data is there, also after a refetch that failed", () => {
        render(<Loaded of={[query({ data: [], isError: true, error: new Error("weg") })]} what="Regeln">Noch keine Regeln</Loaded>);
        expect(screen.getByText("Noch keine Regeln")).toBeTruthy();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("names what failed and fetches only that again", () => {
        const failed = query({ isError: true, error: new Error("Interner Fehler") });
        const loaded = query({ data: [] });
        render(<Loaded of={[loaded, failed]} what="Regeln">Noch keine Regeln</Loaded>);
        expect(screen.getByRole("alert").textContent).toContain("Regeln nicht geladen");
        expect(screen.getByText("Interner Fehler")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
        expect(failed.refetch).toHaveBeenCalledOnce();
        expect(loaded.refetch).not.toHaveBeenCalled();
    });
});
