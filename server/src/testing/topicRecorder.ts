// Records which topics each write route announces, for comparing before and after a change of the
// server (plans/server-architektur.md, phase B). Only on with MBM_RECORD_TOPICS=<directory>: each
// test app then writes what it saw there as one JSON file when it closes.

import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { EventHub } from "../http/events.js";

export function recordTopics(app: FastifyInstance, events: EventHub): (() => void) | null {
    const dir = process.env.MBM_RECORD_TOPICS;
    if (!dir) return null;
    const seen = new Map<string, Set<string>>();
    let current: string | null = null;
    const note = (...topics: string[]) => {
        if (!current) return;
        const set = seen.get(current) ?? new Set<string>();
        for (const t of topics) set.add(t);
        seen.set(current, set);
    };
    app.addHook("preHandler", async (request) => {
        current = request.method === "GET" ? null : `${request.method} ${request.routeOptions.url}`;
        if (current) seen.set(current, seen.get(current) ?? new Set());
    });
    app.addHook("onSend", async () => {
        current = null;
    });
    const changed = events.changed.bind(events);
    const changedForUser = events.changedForUser.bind(events);
    const profileChanged = events.profileChanged.bind(events);
    events.changed = (...topics) => {
        note(...topics);
        changed(...topics);
    };
    events.changedForUser = (userId, fromDevice, ...topics) => {
        note(...topics.map((t) => `own:${t}`));
        changedForUser(userId, fromDevice, ...topics);
    };
    events.profileChanged = (userId, fromDevice) => {
        note("profile");
        profileChanged(userId, fromDevice);
    };
    return () => {
        const out = Object.fromEntries([...seen].map(([k, v]) => [k, [...v].sort()]));
        writeFileSync(path.join(dir, `${randomUUID()}.json`), JSON.stringify(out));
    };
}
