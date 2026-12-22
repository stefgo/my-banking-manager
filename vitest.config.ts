import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        projects: [
            { test: { name: "shared", root: "shared", include: ["src/**/*.test.ts"] } },
            { test: { name: "scripts", root: "scripts", include: ["*.test.ts"] } },
            {
                resolve: { conditions: ["development"] },
                ssr: { resolve: { conditions: ["development"] } },
                test: { name: "server", root: "server", include: ["src/**/*.test.ts"], testTimeout: 20000 },
            },
            {
                resolve: { conditions: ["development"] },
                ssr: { resolve: { conditions: ["development"] } },
                test: { name: "fints", root: "connectors/fints", include: ["src/**/*.test.ts"], testTimeout: 20000 },
            },
            {
                resolve: { conditions: ["development"] },
                ssr: { resolve: { conditions: ["development"] } },
                test: { name: "enablebanking", root: "connectors/enablebanking", include: ["src/**/*.test.ts"] },
            },
            {
                resolve: { conditions: ["development"] },
                ssr: { resolve: { conditions: ["development"] } },
                test: { name: "vwbank", root: "connectors/vwbank", include: ["src/**/*.test.ts"] },
            },
            {
                resolve: { conditions: ["development"] },
                ssr: { resolve: { conditions: ["development"] } },
                test: { name: "web", root: "clients/web", include: ["src/**/*.test.ts"] },
            },
            {
                // Components in a browser-like DOM (plans/web-client-architektur.md, Phase D)
                resolve: { conditions: ["development"] },
                ssr: { resolve: { conditions: ["development"] } },
                test: {
                    name: "web-ui",
                    root: "clients/web",
                    include: ["src/**/*.test.tsx"],
                    environment: "jsdom",
                    setupFiles: ["src/testing/setup.ts"],
                },
            },
        ],
    },
});
