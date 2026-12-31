// How MBM linked moves between own accounts until the supplied rules took over (migration 0064): fixed
// features, tried from the strongest down. Only the tests use it, to compare the rules with it.

import { cleanIban } from "../services/returns.js";

export type LinkFeature = "reference" | "iban" | "amount";

/** Days between the two bookings. */
export const REFERENCE_DAYS = 10;
export const IBAN_DAYS = 5;

/** A booking without a counter booking, with the bank's own day and texts and the amount that counts. */
export interface LinkBooking {
    id: number;
    accountId: number;
    accountIban: string | null;
    amount: number;
    date: string;
    counterparty: string;
    ultimateParty: string;
    remittance: string;
    iban: string | null;
    reference: string;
}

export interface LinkPair {
    /** The booking the money left with. */
    outId: number;
    /** The booking it came in with. */
    inId: number;
    feature: LinkFeature;
}

export interface LinkResult {
    sure: LinkPair[];
    /** Every pair of which one or both bookings fit more than one other. */
    ambiguous: LinkPair[];
}

interface Node {
    b: LinkBooking;
    day: number;
    iban: string;
    accountIban: string;
    reference: string;
}

interface Edge {
    out: Node;
    in: Node;
    feature: LinkFeature;
    days: number;
}

const dayOf = (date: string): number => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

const knownReference = (s: string): string => {
    const t = s.trim();
    return t.toUpperCase() === "NOTPROVIDED" ? "" : t;
};

const toNode = (b: LinkBooking): Node => ({
    b,
    day: dayOf(b.date),
    iban: cleanIban(b.iban),
    accountIban: cleanIban(b.accountIban),
    reference: knownReference(b.reference),
});

/** One side names the other's account, and the other side does not name a different one. */
function ibanFits(a: Node, b: Node): boolean {
    const names = (x: Node, y: Node) => x.iban !== "" && x.iban === y.accountIban;
    const contradicts = (x: Node, y: Node) => x.iban !== "" && y.accountIban !== "" && x.iban !== y.accountIban;
    return (names(a, b) && !contradicts(b, a)) || (names(b, a) && !contradicts(a, b));
}

/** What speaks for the two being one move; null when nothing does. */
function featureOf(a: Node, b: Node): LinkFeature | null {
    if (a.b.accountId === b.b.accountId || !ibanFits(a, b)) return null;
    const days = Math.abs(a.day - b.day);
    if (a.reference !== "" && a.reference === b.reference && days <= REFERENCE_DAYS) return "reference";
    if (days <= IBAN_DAYS) return "iban";
    return null;
}

/** All pairs of opposite amounts with a feature. */
function edgesOf(nodes: Node[]): Edge[] {
    const byAmount = new Map<number, { outs: Node[]; ins: Node[] }>();
    for (const n of nodes) {
        if (n.b.amount === 0) continue;
        const key = Math.abs(n.b.amount);
        let group = byAmount.get(key);
        if (!group) byAmount.set(key, (group = { outs: [], ins: [] }));
        (n.b.amount < 0 ? group.outs : group.ins).push(n);
    }
    const edges: Edge[] = [];
    for (const { outs, ins } of byAmount.values()) {
        if (!outs.length || !ins.length) continue;
        ins.sort((a, b) => a.day - b.day || a.b.id - b.b.id);
        for (const out of outs) {
            let lo = 0;
            let hi = ins.length;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (ins[mid]!.day < out.day - REFERENCE_DAYS) lo = mid + 1;
                else hi = mid;
            }
            for (; lo < ins.length && ins[lo]!.day <= out.day + REFERENCE_DAYS; lo++) {
                const feature = featureOf(out, ins[lo]!);
                if (feature) edges.push({ out, in: ins[lo]!, feature, days: Math.abs(out.day - ins[lo]!.day) });
            }
        }
    }
    return edges;
}

/** The edges per booking. */
function perNode(edges: readonly Edge[]): Map<Node, Edge[]> {
    const out = new Map<Node, Edge[]>();
    for (const e of edges)
        for (const n of [e.out, e.in]) {
            const list = out.get(n);
            if (list) list.push(e);
            else out.set(n, [e]);
        }
    return out;
}

/** By distance: each side is the other's nearest, or all nearest ones of both sides are interchangeable. */
function nearestPairs(edges: readonly Edge[]): Edge[] {
    const nearest = new Map<Node, Edge[]>();
    for (const [n, list] of perNode(edges)) {
        const min = Math.min(...list.map((e) => e.days));
        nearest.set(n, list.filter((e) => e.days === min));
    }
    const mutual = edges.filter((e) => nearest.get(e.out)!.includes(e) && nearest.get(e.in)!.includes(e));
    const partners = perNode(mutual);
    const found: Edge[] = [];
    const done = new Set<Node>();
    for (const e of mutual) {
        if (done.has(e.out) || done.has(e.in)) continue;
        // Everything nearest to the two, on both sides
        const outs = [...new Set(nearest.get(e.in)!.map((x) => x.out))];
        const ins = [...new Set(nearest.get(e.out)!.map((x) => x.in))];
        const alike = (list: Node[]) => list.every((n) => n.b.accountId === list[0]!.b.accountId && n.day === list[0]!.day);
        const complete = outs.every((o) => nearest.get(o)!.length === ins.length) && ins.every((i) => nearest.get(i)!.length === outs.length) && outs.every((o) => partners.get(o)?.length === ins.length);
        for (const n of [...outs, ...ins]) done.add(n);
        if (outs.length !== ins.length || !complete || !alike(outs) || !alike(ins)) continue;
        const byId = (a: Node, b: Node) => a.b.id - b.b.id;
        outs.sort(byId);
        ins.sort(byId);
        outs.forEach((o, i) => found.push(mutual.find((x) => x.out === o && x.in === ins[i])!));
    }
    return found;
}

/** Pairs among `bookings`. */
export function findPairs(bookings: readonly LinkBooking[]): LinkResult {
    const all = edgesOf(bookings.map(toNode));
    const sure: LinkPair[] = [];
    const ambiguous: LinkPair[] = [];
    const taken = new Set<Node>();
    const open = new Set<Node>();
    const pair = (e: Edge): LinkPair => ({ outId: e.out.b.id, inId: e.in.b.id, feature: e.feature });
    const tiers: [LinkFeature[], (edges: readonly Edge[]) => Edge[]][] = [
        [["reference"], nearestPairs],
        // A pair with the same reference also names the IBAN, so it competes here as well
        [["reference", "iban"], nearestPairs],
    ];
    for (const [features, choose] of tiers) {
        // Settled in a round, a pair may leave others with one choice only
        for (;;) {
            const edges = all.filter((e) => features.includes(e.feature) && !taken.has(e.out) && !taken.has(e.in) && !open.has(e.out) && !open.has(e.in));
            const found = choose(edges);
            for (const e of found) {
                sure.push(pair(e));
                taken.add(e.out);
                taken.add(e.in);
            }
            if (found.length) continue;
            // What is left here fits more than one: no weaker feature decides it
            for (const e of edges) {
                ambiguous.push(pair(e));
                open.add(e.out);
                open.add(e.in);
            }
            break;
        }
    }
    return { sure, ambiguous };
}
