// A server for component tests: answers the routes of the shared route list from handlers, checks
// every answer against the route's response schema and records each request. Data are made up.

import { vi } from "vitest";
import type { z } from "zod";
import { routes, type RouteDef } from "@mbm/shared";
import { startData } from "./fixtures";

type Routes = typeof routes;
export type RouteName = keyof Routes;

export interface FakeRequest {
    params: Record<string, string>;
    query: URLSearchParams;
    body: unknown;
}

/** An error answer of the server. */
export interface Failure {
    failure: { status: number; error: string; message: string };
}
export const failure = (status: number, error: string, message: string): Failure => ({ failure: { status, error, message } });

type Answer<K extends RouteName> = z.input<Routes[K]["response"]> | Failure;
export type Handlers = { [K in RouteName]?: Answer<K> | ((req: FakeRequest) => Answer<K> | Promise<Answer<K>>) };

export interface Call {
    route: RouteName;
    params: Record<string, string>;
    query: URLSearchParams;
    body: unknown;
}

const compiled = (Object.entries(routes) as [RouteName, RouteDef][]).map(([name, def]) => {
    const keys: string[] = [];
    const pattern = def.path.replace(/:(\w+)/g, (_, k: string) => {
        keys.push(k);
        return "([^/]+)";
    });
    return { name, def, keys, re: new RegExp(`^${pattern}$`) };
});

function match(method: string, path: string): { name: RouteName; def: RouteDef; params: Record<string, string> } | null {
    // A fixed segment wins over a parameter, as in the server's router ("unread" is no id)
    const hits = compiled.filter((c) => c.def.method === method && c.re.test(path));
    hits.sort((a, b) => a.keys.length - b.keys.length);
    const hit = hits[0];
    if (!hit) return null;
    const m = hit.re.exec(path)!;
    return { name: hit.name, def: hit.def, params: Object.fromEntries(hit.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)])) };
}

const json = (status: number, body: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let current: FakeApi | null = null;

export interface FakeApi {
    /** Every request so far, oldest first. */
    calls: Call[];
    /** The requests of one route. */
    callsOf(route: RouteName): Call[];
    /** Answers that broke their schema and requests no handler knew. */
    problems: string[];
    /** Replaces or adds handlers. */
    set(handlers: Handlers): void;
}

/**
 * Answers `fetch` from the handlers; without one the answers of a signed-in user with nothing
 * stored yet (`startData`). A handler may be a fixed answer or a function of the request.
 */
export function fakeApi(handlers: Handlers = {}): FakeApi {
    let all: Handlers = { ...startData(), ...handlers };
    const api: FakeApi = {
        calls: [],
        problems: [],
        callsOf: (route) => api.calls.filter((c) => c.route === route),
        set: (h) => {
            all = { ...all, ...h };
        },
    };
    current = api;
    vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string, init?: RequestInit) => {
            const url = new URL(input, "http://mbm.test");
            const method = init?.method ?? "GET";
            const hit = match(method, url.pathname);
            if (!hit) {
                api.problems.push(`no route for ${method} ${url.pathname}`);
                return json(404, { error: "not_found", message: "Unbekannte Route" });
            }
            const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
            const req = { params: hit.params, query: url.searchParams, body };
            api.calls.push({ route: hit.name, ...req });
            const handler = all[hit.name] as unknown;
            if (handler === undefined) {
                api.problems.push(`no answer for ${hit.name}`);
                return json(404, { error: "not_found", message: "Keine Antwort im Test" });
            }
            const answer = (typeof handler === "function" ? await (handler as (r: FakeRequest) => unknown)(req) : handler) as unknown;
            if (answer && typeof answer === "object" && "failure" in answer) {
                const f = (answer as Failure).failure;
                return json(f.status, { error: f.error, message: f.message });
            }
            const checked = hit.def.response.safeParse(answer);
            if (!checked.success) api.problems.push(`${hit.name}: answer breaks its schema: ${checked.error.message}`);
            return json(200, answer);
        }),
    );
    return api;
}

/** Fails the test that left problems behind (called after each test). */
export function checkApi(): void {
    const api = current;
    current = null;
    vi.unstubAllGlobals();
    if (api?.problems.length) throw new Error(`Fake API:\n${api.problems.join("\n")}`);
}
