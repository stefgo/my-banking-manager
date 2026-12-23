import { pino } from "pino";
import { buildApp } from "./app.js";
import { ConfigError, loadConfig, unknownEnv, type Config } from "./config.js";
import { createPrettyOutput } from "./logFormat.js";
import { Vault } from "./vault.js";

// Everything the server creates (database, WAL, key store, bank directory) is for its own user only
process.umask(0o077);

/** A mistake in the configuration ends the start with what to correct, not with a stack trace. */
function readConfig(): Config {
    try {
        return loadConfig();
    } catch (e) {
        if (!(e instanceof ConfigError)) throw e;
        console.error(["MBM startet nicht, die Konfiguration hat Fehler:", ...e.problems.map((p) => `- ${p}`)].join("\n"));
        process.exit(1);
    }
}

const config = readConfig();
const prettyOutput = process.stdout.isTTY ? await createPrettyOutput() : undefined;
const logger = pino(
    {
        level: config.logLevel,
        // Never log credentials or bank data
        redact: { paths: ["req.headers.cookie", "req.headers.authorization", "*.password", "*.recoveryKey", "*.pin", "*.code", "*.privateKey", "*.credentials", "*.state", "*.sessionId"], remove: true },
    },
    prettyOutput,
);

// The names only: a value could be a secret
const unknown = unknownEnv();
if (unknown.length) logger.warn(`Unknown environment variables, without effect: ${unknown.join(", ")}`);

const vault = new Vault(config, logger);
const { app } = await buildApp(config, vault, logger);

await app.listen({ host: config.host, port: config.port });
logger.info(`My Banking Manager on port ${config.port}, ${vault.state() === "setup" ? "not set up yet" : vault.state()}`);
// Behind a proxy without trustProxy every request comes from the proxy's address and would count as internal
if (config.passwordNetworks.length && config.trustProxy === false) {
    logger.warn("passwordNetworks is set, trustProxy is not: behind a reverse proxy every request counts as coming from its address. Set trustProxy (MBM_TRUST_PROXY) to the proxy's address.");
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, async () => {
        await app.close();
        vault.close();
        process.exit(0);
    });
}
