import { describe, expect, it } from "vitest";
import { readDragNode } from "./treeDrag";

describe("readDragNode", () => {
    it("reads a dragged row", () => {
        const node = { kind: "category", id: 4, parentId: null, index: 2, hasChildren: true };
        expect(readDragNode(JSON.stringify(node))).toEqual(node);
    });

    it("takes the row without a category", () => {
        expect(readDragNode(JSON.stringify({ kind: "none", id: 0, parentId: null, index: 0 }))).toEqual({ kind: "none", id: 0, parentId: null, index: 0 });
    });

    it.each([
        ["no JSON", "Text aus einem anderen Fenster"],
        ["another shape", JSON.stringify({ name: "x" })],
        ["an unknown kind", JSON.stringify({ kind: "user", id: 1, parentId: null, index: 0 })],
        ["a negative index", JSON.stringify({ kind: "account", id: 1, parentId: 2, index: -1 })],
    ])("refuses %s", (_, raw) => {
        expect(readDragNode(raw)).toBeNull();
    });
});
