import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { ConfigError, loadConfig, unknownEnv } from "./config.js";

const cwd = mkdtempSync(path.join(tmpdir(), "mbm-config-"));
afterAll(() => rmSync(cwd, { recursive: true, force: true }));

const file = path.join(cwd, "own.yaml");
const fromFile = (yaml: string) => {
    writeFileSync(file, yaml);
    return loadConfig({ MBM_CONFIG: file }, cwd);
};
const fromEnv = (env: Record<string, string>) => loadConfig(env, cwd);

describe("config.yaml", () => {
    it.each([
        ["passwordNetwork: [192.168.178.0/24]", "„passwordNetwork“"],
        ["profileDefaults:\n  web:\n    themes: dark", "„profileDefaults.web.themes“"],
        ["profileDefaults:\n  android: {}", "„profileDefaults.android“"],
        ["connectors:\n  fint:\n    embedded: true", "„connectors.fint“"],
    ])("refuses the unknown setting in %j and names it", (yaml, name) => {
        expect(() => fromFile(yaml)).toThrow(ConfigError);
        expect(() => fromFile(yaml)).toThrow(`Unbekannte Einstellung ${name}`);
    });

    it("names every problem at once, in German", () => {
        expect(() => fromFile("port: viel\nsessionDay: 3")).toThrow(/^port: Ungültige Eingabe.*\nUnbekannte Einstellung „sessionDay“/);
        expect(() => fromFile("- port")).toThrow("name: wert");
        expect(() => fromFile("port: [")).toThrow("nicht lesbar");
    });

    it("takes correct settings, and an empty or missing file", () => {
        expect(fromFile("passwordNetworks: [192.168.178.0/24]\nprofileDefaults:\n  ios:\n    theme: dark\ntrustProxy: loopback, 172.16.0.0/12")).toMatchObject({
            passwordNetworks: ["192.168.178.0/24"], profileDefaults: { ios: { theme: "dark" } }, trustProxy: "loopback, 172.16.0.0/12",
        });
        expect(fromFile("").port).toBe(3040);
        expect(fromEnv({}).port).toBe(3040);
    });
});

describe("environment", () => {
    it.each(["MBM_PASSWORD_NETWORKS", "MBM_ALLOWED_ORIGINS"])("refuses a list without an entry in %s; an empty variable is not set", (name) => {
        expect(() => fromEnv({ [name]: "," })).toThrow(`${name}: Die Liste hat keinen Eintrag`);
        expect(() => fromEnv({ [name]: " " })).toThrow(ConfigError);
        expect(fromEnv({ [name]: "" })).toMatchObject({ passwordNetworks: [], allowedOrigins: [] });
    });

    it("reads yes and no alike everywhere, and nothing else", () => {
        for (const no of ["0", "false", "no", "off", "False"]) {
            expect(fromEnv({ MBM_BANK_DIRECTORY_UPDATE: no }).bankDirectoryUpdate).toBe(false);
            expect(fromEnv({ MBM_TRUST_PROXY: no }).trustProxy).toBe(false);
            writeFileSync(file, "connectors:\n  vwbank:\n    embedded: true\n");
            expect(loadConfig({ MBM_CONFIG: file, MBM_VWBANK_EMBEDDED: no }, cwd).connectors).toEqual({});
        }
        for (const yes of ["1", "true", "YES", "on"]) {
            expect(fromEnv({ MBM_BANK_DIRECTORY_UPDATE: yes }).bankDirectoryUpdate).toBe(true);
            expect(fromEnv({ MBM_FINTS_EMBEDDED: yes }).connectors).toEqual({ fints: { embedded: true } });
        }
        expect(() => fromEnv({ MBM_BANK_DIRECTORY_UPDATE: "nein" })).toThrow("MBM_BANK_DIRECTORY_UPDATE: erwartet");
        expect(() => fromEnv({ MBM_FINTS_EMBEDDED: "2" })).toThrow("MBM_FINTS_EMBEDDED: erwartet");
    });

    it("trusts a proxy only by true or by its address", () => {
        expect(fromEnv({ MBM_TRUST_PROXY: "true" }).trustProxy).toBe(true);
        expect(fromEnv({ MBM_TRUST_PROXY: "172.16.0.0/12,127.0.0.1" }).trustProxy).toBe("172.16.0.0/12,127.0.0.1");
        for (const wrong of ["1", "yes", "172.16.0.0/33", "proxy"]) expect(() => fromEnv({ MBM_TRUST_PROXY: wrong }), wrong).toThrow("trustProxy: erwartet");
    });

    it("names variables nobody reads, but none that the documentation or Compose uses", () => {
        expect(unknownEnv({ MBM_PASSWORD_NETWORK: "geheim", MBM_PORT: "1", HOME: "/" })).toEqual(["MBM_PASSWORD_NETWORK"]);
        const root = path.resolve(import.meta.dirname, "../..");
        const text = ["docs/konfiguration.md", "docs/sicherheit.md", "docs/operations.md", "docs/development.md", ".env.example", "compose.yaml", "compose.split.yaml", "docker/server-full.Dockerfile"].map((f) => readFileSync(path.join(root, f), "utf8")).join("\n");
        const names = [...new Set(text.match(/\bMBM_[A-Z0-9_]*[A-Z0-9]\b/g))];
        expect(names.length).toBeGreaterThan(20);
        expect(unknownEnv(Object.fromEntries(names.map((n) => [n, "x"])))).toEqual([]);
    });

    it("starts with the environment of both Compose files", () => {
        const root = path.resolve(import.meta.dirname, "../..");
        for (const f of ["compose.yaml", "compose.split.yaml"]) {
            const { services } = parse(readFileSync(path.join(root, f), "utf8")) as { services: Record<string, { environment?: Record<string, string> }> };
            const env = Object.fromEntries(Object.entries(services.server!.environment ?? {}).map(([k, v]) => [k, String(v).replace(/\$\{\w+:-([^}]*)\}/g, "$1")]));
            expect(() => fromEnv(env), f).not.toThrow();
        }
    });
});
