import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyDurably, writeDurably } from "./durable.js";

/** The calls that matter, in order, and which of them fails. */
const { log, state } = vi.hoisted(() => ({ log: [] as string[], state: { failing: "", names: new Map<number, string>() } }));
vi.mock("node:fs", async (original) => {
    const fs = await original<typeof import("node:fs")>();
    const step = (what: string) => {
        log.push(what);
        if (state.failing === what) throw new Error(`no ${what}`);
    };
    return {
        ...fs,
        openSync: (file: string, flags: string) => {
            const fd = fs.openSync(file, flags);
            state.names.set(fd, fs.fstatSync(fd).isDirectory() ? "directory" : "file");
            return fd;
        },
        fsyncSync: (fd: number) => {
            step(`fsync ${state.names.get(fd)}`);
            fs.fsyncSync(fd);
        },
        renameSync: (from: string, to: string) => {
            step("rename");
            fs.renameSync(from, to);
        },
        writeFileSync: (file: string, content: string, o?: object) => {
            if (file.endsWith(".tmp")) step("write");
            fs.writeFileSync(file, content, o);
        },
    };
});

let dir = "";
const file = () => path.join(dir, "keystore.json");
beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "mbm-durable-"));
    writeFileSync(file(), "old");
    log.length = 0;
    state.failing = "";
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("a file that must survive a power failure", () => {
    it("is on the disk before it gets its name, and the name after", () => {
        writeDurably(file(), "new");
        expect(log).toEqual(["write", "fsync file", "rename", "fsync directory"]);
        expect(readFileSync(file(), "utf8")).toBe("new");
        expect(statSync(file()).mode & 0o777).toBe(0o600);
        expect(readdirSync(dir)).toEqual(["keystore.json"]);
    });

    it.each(["write", "fsync file", "rename"])("keeps its old content when this fails: %s", (what) => {
        state.failing = what;
        expect(() => writeDurably(file(), "new")).toThrow(`no ${what}`);
        expect(readFileSync(file(), "utf8")).toBe("old");
        expect(readdirSync(dir)).toEqual(["keystore.json"]);
    });

    it("is written also where a directory cannot be forced to the disk", () => {
        state.failing = "fsync directory";
        writeDurably(file(), "new");
        expect(readFileSync(file(), "utf8")).toBe("new");
    });

    it("is copied the same way", () => {
        copyDurably(file(), path.join(dir, "copy"));
        expect(log).toEqual(["fsync file", "rename", "fsync directory"]);
        expect(readFileSync(path.join(dir, "copy"), "utf8")).toBe("old");
        expect(statSync(path.join(dir, "copy")).mode & 0o777).toBe(0o600);
    });
});
