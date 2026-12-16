// The form of JSON answers without their contents: which fields occur, how often, of which kind and
// how long. Values only for the code fields named in `showValues` and for booleans. Used by the probe.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T/;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const MAX_VALUE_LENGTH = 40;

interface Stats {
    items: number;
    kinds: Map<string, number>;
    maxLength: number;
    values: Map<string, number>;
}

export function kindOf(value: string): string {
    if (value === "") return "empty";
    if (DATE.test(value)) return "date";
    if (INSTANT.test(value)) return "datetime";
    if (DECIMAL.test(value)) return "decimal";
    return "text";
}

export class Shape {
    readonly fields = new Map<string, Stats>();
    count = 0;

    /**
     * `showValues`: the paths whose values are shown, or a test of the path. `valueOk`: a further
     * test of each value (e.g. only short code words).
     */
    constructor(
        private readonly showValues: ReadonlySet<string> | ((path: string) => boolean) = new Set(),
        private readonly valueOk: (value: string) => boolean = () => true,
    ) {}

    private shows(path: string): boolean {
        return typeof this.showValues === "function" ? this.showValues(path) : this.showValues.has(path);
    }

    add(item: unknown): void {
        this.count++;
        const seen = new Set<string>();
        this.walk(item, "", seen);
        for (const p of seen) this.stats(p).items++;
    }

    private stats(path: string): Stats {
        let s = this.fields.get(path);
        if (!s) this.fields.set(path, (s = { items: 0, kinds: new Map(), maxLength: 0, values: new Map() }));
        return s;
    }

    private walk(value: unknown, path: string, seen: Set<string>): void {
        const at = path || "(item)";
        seen.add(at);
        const s = this.stats(at);
        const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
        if (value === null || value === undefined) bump(s.kinds, "null");
        else if (typeof value === "string") {
            bump(s.kinds, kindOf(value));
            if (kindOf(value) === "text") s.maxLength = Math.max(s.maxLength, value.length);
            if (this.shows(at) && value.length <= MAX_VALUE_LENGTH && this.valueOk(value)) bump(s.values, value);
        } else if (typeof value === "boolean") {
            bump(s.kinds, "boolean");
            bump(s.values, String(value));
        } else if (typeof value === "number") {
            bump(s.kinds, Number.isInteger(value) ? "integer" : "number");
            if (this.shows(at)) bump(s.values, String(value));
        } else if (Array.isArray(value)) {
            bump(s.kinds, "array");
            s.maxLength = Math.max(s.maxLength, value.length);
            for (const el of value) this.walk(el, `${path}[]`, seen);
        } else if (typeof value === "object") {
            bump(s.kinds, "object");
            for (const [k, v] of Object.entries(value)) this.walk(v, path ? `${path}.${k}` : k, seen);
        }
    }

    lines(): string[] {
        const paths = [...this.fields.keys()].filter((p) => p !== "(item)").sort();
        const width = Math.max(20, ...paths.map((p) => p.length));
        return paths.map((p) => {
            const s = this.fields.get(p)!;
            const kinds = [...s.kinds].map(([k, n]) => `${k} ${n}`).join(", ");
            const details: string[] = [];
            if (s.maxLength) details.push(`max length ${s.maxLength}`);
            if (s.values.size) details.push([...s.values].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([v, n]) => `${JSON.stringify(v)} ${n}`).join(", "));
            return `  ${p.padEnd(width)}  ${`${s.items}/${this.count}`.padStart(9)}  ${kinds}${details.length ? `  · ${details.join(" · ")}` : ""}`;
        });
    }
}
