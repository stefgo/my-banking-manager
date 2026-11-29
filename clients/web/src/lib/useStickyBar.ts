import { useCallback } from "react";

/**
 * Ref for a bar that sticks to the top of the page: publishes its height as `--sticky-bar` on the
 * root, so the head and the sticky day heads of the list stop below it and the page's scroll padding
 * leaves room for it. The height changes with the error line and wrapping filters.
 * `data-stuck` is set while the bar sticks: only then it paints the page colour over what passes below.
 */
export function useStickyBar() {
    return useCallback((bar: HTMLDivElement | null) => {
        if (!bar) return;
        const root = document.documentElement.style;
        const resized = new ResizeObserver(() => root.setProperty("--sticky-bar", `${bar.offsetHeight}px`));
        const check = () => {
            if (bar.getBoundingClientRect().top <= (parseFloat(getComputedStyle(bar).top) || 0) + 0.5) bar.dataset.stuck = "";
            else delete bar.dataset.stuck;
        };
        check();
        resized.observe(bar);
        window.addEventListener("scroll", check, { passive: true });
        window.addEventListener("resize", check);
        return () => {
            resized.disconnect();
            window.removeEventListener("scroll", check);
            window.removeEventListener("resize", check);
            root.removeProperty("--sticky-bar");
        };
    }, []);
}
