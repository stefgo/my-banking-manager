// Checks that contracts/server-api.yaml still serves apps built from the last release, or that
// APP_API in shared/src/appApi.ts says otherwise.
//
//   npm run contracts:compat                  against the last release tag reachable from HEAD
//   npm run contracts:compat -- --base <ref>  against any commit, tag or branch
//
// Compares the operations the apps use: those in openapi-generator-config.yaml now and at the base.
// Fails when something they use changed and APP_API.level did not rise, or when it breaks them and
// APP_API.min did not rise. Without a release tag, or one without the contract, there is nothing
// to compare.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { compareContracts, judge, levelOf, type Contract } from "./contractCompat.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTRACT = "contracts/server-api.yaml";
const APP_FILTER = "clients/apple/Packages/MBMKit/Sources/MBMCore/openapi-generator-config.yaml";
/** Where the same file was in earlier releases, the newest first. */
const APP_FILTER_BEFORE = ["clients/apple/Sources/MBMCore/openapi-generator-config.yaml"];

const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] }).trim();
const atRef = (ref: string, file: string): string | undefined => {
    try {
        return git("show", `${ref}:${file}`);
    } catch {
        return undefined;
    }
};
const scopeOf = (text: string | undefined): string[] => {
    const config = text ? (parse(text) as { filter?: { operations?: string[] } }) : undefined;
    return config?.filter?.operations ?? [];
};

const args = process.argv.slice(2);
const baseArg = args.indexOf("--base");
let base: string;
if (baseArg >= 0) {
    base = args[baseArg + 1] ?? "";
} else {
    try {
        // Stable releases only: a beta is no state an app is built from
        base = git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", "--exclude", "*-*", "HEAD");
    } catch {
        console.log("No release tag reachable: nothing to compare.");
        process.exit(0);
    }
}

const baseText = atRef(base, CONTRACT);
if (baseText === undefined) {
    console.log(`${base} has no ${CONTRACT}: nothing to compare.`);
    process.exit(0);
}
const baseContract = parse(baseText) as Contract;
const headContract = parse(readFileSync(path.join(root, CONTRACT), "utf8")) as Contract;
const filterAtBase = [APP_FILTER, ...APP_FILTER_BEFORE].map((file) => atRef(base, file)).find((text) => text !== undefined);
const scope = [...scopeOf(readFileSync(path.join(root, APP_FILTER), "utf8")), ...scopeOf(filterAtBase)];

const comparison = compareContracts(baseContract, headContract, scope);
const baseLevel = levelOf(baseContract);
const headLevel = levelOf(headContract);

console.log(`App API: ${base} level ${baseLevel.level} (min ${baseLevel.min}), now level ${headLevel.level} (min ${headLevel.min}); ${new Set(scope).size} operations of the apps.`);
if (!comparison.changed) console.log("What the apps use is unchanged.");
else if (comparison.breaking.length === 0) console.log("What the apps use changed, without breaking them.");
else {
    console.log(`What the apps use changed and breaks apps of level ${baseLevel.level}:`);
    for (const f of comparison.breaking) console.log(`  ${f.operation}${f.at ? ` ${f.at}` : ""}: ${f.rule}`);
}

const errors = judge(comparison, baseLevel, headLevel);
for (const e of errors) console.error(e);
if (errors.length > 0) process.exit(1);
