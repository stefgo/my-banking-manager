// What a row of the account or category tree carries while it is dragged.

import { z } from "zod";

/** `none` is the row "Ohne Kategorie" (id 0). */
const DragNode = z.object({
    kind: z.enum(["group", "account", "category", "none"]),
    id: z.number().int().nonnegative(),
    parentId: z.number().int().nonnegative().nullable(),
    index: z.number().int().nonnegative(),
    hasChildren: z.boolean().optional(),
});
export type DragNode = z.infer<typeof DragNode>;

/** The node from the drag data; null when it is not one (e.g. dragged in from elsewhere). */
export function readDragNode(raw: string): DragNode | null {
    try {
        const parsed = DragNode.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : null;
    } catch {
        return null;
    }
}
