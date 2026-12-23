// Files that must survive a power failure: written under a temporary name, forced to the disk
// (fsync) and renamed, then the directory as well. Whatever happens in between, under the real name
// lies either the old content or the new one, whole.

import { chmodSync, closeSync, copyFileSync, fsyncSync, openSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Forces a file's content to the disk; throws if that fails. */
export function syncFile(file: string): void {
    const fd = openSync(file, "r+");
    try {
        fsyncSync(fd);
    } finally {
        closeSync(fd);
    }
}

/**
 * Forces the names in a directory to the disk. Some file systems (network shares) cannot do that for a
 * directory; the rename has already happened then, so this never fails.
 */
export function syncDir(dir: string): void {
    try {
        const fd = openSync(dir, "r");
        try {
            fsyncSync(fd);
        } finally {
            closeSync(fd);
        }
    } catch {
        // as safe as the file system allows
    }
}

/** Renames within a directory and makes it last. The content of `from` must be on the disk already. */
export function renameDurably(from: string, to: string): void {
    renameSync(from, to);
    syncDir(path.dirname(to));
}

function replace(file: string, write: (tmp: string) => void): void {
    const tmp = `${file}.tmp`;
    try {
        write(tmp);
        chmodSync(tmp, 0o600);
        syncFile(tmp);
        renameSync(tmp, file);
    } catch (err) {
        try {
            rmSync(tmp, { force: true });
        } catch {
            // the first error counts
        }
        throw err;
    }
    syncDir(path.dirname(file));
}

/** Replaces `file`, readable for its owner only. If that fails, the old content stays. */
export const writeDurably = (file: string, content: string): void => replace(file, (tmp) => writeFileSync(tmp, content, { mode: 0o600 }));

/** Copies `from` to `file`, as `writeDurably`. */
export const copyDurably = (from: string, file: string): void => replace(file, (tmp) => copyFileSync(from, tmp));
