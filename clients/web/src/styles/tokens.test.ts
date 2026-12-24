// Keeps the design values of app.css in one place: rules
// take font sizes and corner radii from the tokens on :root, and light and dark are one block of
// light-dark() values, not two copies that drift apart. Text colours keep AA contrast (step 1.2).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Read from disk: Vitest hands CSS imports to tests as empty strings, even with ?raw
const css = readFileSync(new URL("./app.css", import.meta.url), "utf8");

/** The :root block with the tokens, and everything after it. */
const rootStart = css.indexOf(":root {");
const rootEnd = css.indexOf("\n}\n", rootStart);
const root = css.slice(rootStart, rootEnd);
const rules = css.slice(rootEnd);

/** Line numbers (1-based, in app.css) of the rule text matching a pattern. */
function linesOf(pattern: RegExp): string[] {
    const offset = css.slice(0, rootEnd).split("\n").length - 1;
    return rules
        .split("\n")
        .map((line, i) => [i + offset + 1, line] as const)
        .filter(([, line]) => pattern.test(line))
        .map(([n, line]) => `${n}: ${line.trim().slice(0, 100)}`);
}

const defined = new Set([...root.matchAll(/(--[a-z0-9-]+):/g)].map((m) => m[1]));

/** Tokens used as text colour, and the backgrounds text sits on. */
const TEXT = ["--fg", "--muted", "--faint", "--iris", "--pos", "--warn", "--neg"];
const BACKGROUNDS = ["--bg", "--surface", "--surface-2"];
/** Text colours that also stand on a chosen row or control, --iris-soft over a background. */
const TEXT_CHOSEN = ["--fg", "--muted", "--faint", "--iris"];

/** The light (0) or dark (1) value of a token written as light-dark(#rrggbb, #rrggbb). */
function colour(token: string, side: 0 | 1): string {
    const m = new RegExp(`${token}:\\s*light-dark\\((#[0-9a-fA-F]{6}),\\s*(#[0-9a-fA-F]{6})\\)`).exec(root);
    if (!m) throw new Error(`${token} is not light-dark(#rrggbb, #rrggbb)`);
    return m[side + 1]!;
}

/** Relative luminance after WCAG 2.2. */
function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
}

/** `--iris-soft` laid over a background, as #rrggbb. */
function chosen(back: string, side: 0 | 1): string {
    const rgba = "rgba\\((\\d+), (\\d+), (\\d+), ([\\d.]+)\\)";
    const m = new RegExp(`--iris-soft:\\s*light-dark\\(${rgba},\\s*${rgba}\\)`).exec(root);
    if (!m) throw new Error("--iris-soft is not light-dark(rgba(…), rgba(…))");
    const [r, g, b, alpha] = m.slice(1 + side * 4, 5 + side * 4).map(Number);
    const under = colour(back, side);
    return `#${[r, g, b].map((c, i) => Math.round(c! * alpha! + parseInt(under.slice(1 + i * 2, 3 + i * 2), 16) * (1 - alpha!)).toString(16).padStart(2, "0")).join("")}`;
}

const SCHEMES = [["light", 0], ["dark", 1]] as const;

describe("design tokens", () => {
    it("reads app.css with its tokens", () => {
        expect(rootStart).toBeGreaterThan(0);
        expect(defined.has("--fs-1") && defined.has("--r-md")).toBe(true);
    });

    it("rules take font sizes from the type scale", () => {
        // clamp() and em stay allowed: a figure that scales with the window or its parent
        expect(linesOf(/font-size:\s*[0-9.]+px/)).toEqual([]);
    });

    it("rules take corner radii from the radius tokens", () => {
        expect(linesOf(/radius:[^;}]*\b[0-9.]+px/)).toEqual([]);
    });

    it("every scale token a rule uses exists", () => {
        const used = new Set([...rules.matchAll(/var\((--(?:fs|r)-[a-z0-9-]+)\)/g)].map((m) => m[1]));
        expect([...used].filter((t) => !defined.has(t))).toEqual([]);
    });

    it("text colours reach 4.5:1 (WCAG AA) on every page and card background, light and dark", () => {
        const failing: string[] = [];
        for (const [scheme, side] of SCHEMES) {
            for (const text of TEXT) {
                for (const back of BACKGROUNDS) {
                    const ratio = contrast(colour(text, side), colour(back, side));
                    if (ratio < 4.5) failing.push(`${scheme}: ${text} on ${back} ${ratio.toFixed(2)}`);
                }
            }
        }
        expect(failing).toEqual([]);
    });

    it("text on a filled iris area and on a chosen row reaches 4.5:1 too", () => {
        const failing: string[] = [];
        for (const [scheme, side] of SCHEMES) {
            const filled = contrast(colour("--on-act", side), colour("--act", side));
            if (filled < 4.5) failing.push(`${scheme}: --on-act on --act ${filled.toFixed(2)}`);
            for (const text of TEXT_CHOSEN) {
                for (const back of BACKGROUNDS) {
                    const ratio = contrast(colour(text, side), chosen(back, side));
                    if (ratio < 4.5) failing.push(`${scheme}: ${text} on --iris-soft over ${back} ${ratio.toFixed(2)}`);
                }
            }
        }
        expect(failing).toEqual([]);
    });

    it("the focus ring stands out 3:1 from every background and from a chosen row", () => {
        const failing: string[] = [];
        for (const [scheme, side] of SCHEMES) {
            for (const back of BACKGROUNDS) {
                for (const under of [colour(back, side), chosen(back, side)]) {
                    const ratio = contrast(colour("--focus", side), under);
                    if (ratio < 3) failing.push(`${scheme}: --focus on ${under} ${ratio.toFixed(2)}`);
                }
            }
        }
        expect(failing).toEqual([]);
    });

    it("text on iris takes the colour made for it", () => {
        // --iris is a text colour; an area with text on it is --act with --on-act
        expect(linesOf(/background: var\(--iris\);[^}]*color:/)).toEqual([]);
        expect(css).not.toMatch(/--on-iris/);
    });

    it("light and dark are one block of light-dark() values", () => {
        expect(css).not.toMatch(/prefers-color-scheme/);
        // [data-theme] only fixes the scheme; the values themselves live in :root
        expect(linesOf(/\[data-theme/)).toEqual([
            expect.stringContaining(':root[data-theme="dark"] { color-scheme: dark; }'),
            expect.stringContaining(':root[data-theme="light"] { color-scheme: light; }'),
        ]);
    });
});
