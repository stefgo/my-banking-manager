import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "./queries";
import { connectEvents } from "./socket";

/** A WebSocket that opens, closes and receives only when the test says so. */
class FakeSocket {
    static readonly OPEN = 1;
    static all: FakeSocket[] = [];
    readyState = 0;
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onclose: ((e: { code: number }) => void) | null = null;
    constructor(readonly url: string) {
        FakeSocket.all.push(this);
    }
    open() {
        this.readyState = FakeSocket.OPEN;
        this.onopen?.();
    }
    drop(code = 1006) {
        this.readyState = 3;
        this.onclose?.({ code });
    }
    receive(data: unknown) {
        this.onmessage?.({ data });
    }
    close() {
        this.readyState = 3;
    }
}

const last = (): FakeSocket => FakeSocket.all.at(-1)!;

describe("connectEvents", () => {
    let stop: (() => void) | undefined;
    let invalidate: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        vi.useFakeTimers();
        FakeSocket.all = [];
        vi.stubGlobal("WebSocket", FakeSocket);
        vi.stubGlobal("location", { protocol: "http:", host: "mbm.test" });
        invalidate = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);
    });

    afterEach(() => {
        stop?.();
        stop = undefined;
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("connects to the events of the server", () => {
        stop = connectEvents();
        expect(last().url).toBe("ws://mbm.test/api/events");
    });

    it("loads nothing again on the first connection", () => {
        stop = connectEvents();
        last().open();
        expect(invalidate).not.toHaveBeenCalled();
    });

    it("marks every query outdated once connected again, as events in between are lost", () => {
        stop = connectEvents();
        last().open();
        last().drop();
        vi.advanceTimersByTime(1000);
        expect(FakeSocket.all).toHaveLength(2);
        last().open();
        expect(invalidate).toHaveBeenCalledWith();
    });

    it("waits longer after each failed attempt, at most 30 seconds, and starts over once connected", () => {
        stop = connectEvents();
        const waits: number[] = [];
        for (let i = 0; i < 7; i++) {
            const before = FakeSocket.all.length;
            last().drop();
            let waited = 0;
            while (FakeSocket.all.length === before) {
                vi.advanceTimersByTime(500);
                waited += 500;
            }
            waits.push(waited);
        }
        expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
        last().open();
        last().drop();
        vi.advanceTimersByTime(1000);
        expect(FakeSocket.all).toHaveLength(9);
    });

    it.each([4401, 4403, 4423])("does not connect again when the server closes with %i", (code) => {
        stop = connectEvents();
        last().open();
        last().drop(code);
        vi.advanceTimersByTime(60_000);
        expect(FakeSocket.all).toHaveLength(1);
    });

    it("passes over a message it cannot read", () => {
        stop = connectEvents();
        last().open();
        expect(() => last().receive("<html>")).not.toThrow();
        expect(() => last().receive(JSON.stringify({ type: "unknown" }))).not.toThrow();
        expect(invalidate).not.toHaveBeenCalled();
    });

    it("refreshes the topics a change names", () => {
        stop = connectEvents();
        last().open();
        last().receive(JSON.stringify({ type: "changed", topics: ["groups"] }));
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["groups"] });
    });

    it("stays closed once stopped", () => {
        stop = connectEvents();
        last().open();
        stop();
        stop = undefined;
        last().drop();
        vi.advanceTimersByTime(60_000);
        expect(FakeSocket.all).toHaveLength(1);
    });
});
