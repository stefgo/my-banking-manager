// Runs the checks side by side and prints one line for each, with the whole output of those that failed.
//
//   npm run check               tests, typecheck of every workspace, lint, parity fixtures up to date
//   npm run typecheck           the typechecks alone
//
// Plain JavaScript: it starts before anything is compiled, and without a loader.

import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";

const WORKSPACES = ["shared", "server", "connectors/fints", "connectors/enablebanking", "connectors/vwbank", "clients/web"];
const cores = availableParallelism();

const typechecks = WORKSPACES.map((w) => ({ name: `typecheck ${w}`, args: ["run", "typecheck", "-w", w] }));
const lint = { name: "lint", args: ["run", "lint"] };
// The expectations of MBMCore against the web client; out of date after a change there: npm run parity
const parity = { name: "parity", args: ["run", "parity:check"] };
// Leaves cores to the checks beside it: more processes than cores make the tests slower and those with a clock fail
const test = { name: "test", args: ["test", "--", `--maxWorkers=${Math.max(1, cores - 3)}`] };

const only = process.argv[2];
if (only !== undefined && only !== "typecheck") {
    console.error(`Unknown: ${only}. Use "typecheck" or nothing.`);
    process.exit(2);
}

/** Runs one check and reports it; resolves to whether it passed. */
function run({ name, args }) {
    const start = Date.now();
    return new Promise((resolve) => {
        const child = spawn("npm", args, { stdio: ["ignore", "pipe", "pipe"] });
        const output = [];
        child.stdout.on("data", (d) => output.push(d));
        child.stderr.on("data", (d) => output.push(d));
        const done = (ok) => {
            console.log(`${ok ? "✓" : "✗"} ${name}  ${((Date.now() - start) / 1000).toFixed(0)} s`);
            if (!ok) console.log(Buffer.concat(output).toString());
            resolve(ok);
        };
        child.on("error", (err) => {
            output.push(Buffer.from(String(err)));
            done(false);
        });
        child.on("close", (code) => done(code === 0));
    });
}

/** Works through the list with at most `limit` checks at a time. */
async function pool(list, limit) {
    const queue = [...list];
    const results = [];
    const worker = async () => {
        for (let next = queue.shift(); next; next = queue.shift()) results.push(await run(next));
    };
    await Promise.all(Array.from({ length: limit }, worker));
    return results.every(Boolean);
}

// The slowest first, so none of them is left alone at the end
const small = [...typechecks].reverse();
const ok = only ? await pool(small, Math.min(small.length, Math.max(1, Math.floor(cores / 2)))) : (await Promise.all([pool([test], 1), pool([lint, ...small, parity], 2)])).every(Boolean);
process.exit(ok ? 0 : 1);
