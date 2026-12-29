import { useLayoutEffect, useRef } from "react";

/**
 * The scrollbar of the page beside the list while a details panel is open. The window scrolls the
 * list, so its own scrollbar would stand at the edge of the window, right of the panel, and look
 * like the panel's; the stylesheet hides it then. This one is a narrow scroll area as long as the
 * page that follows the window, and the window follows it.
 */
export function PageScrollbar() {
    const ref = useRef<HTMLDivElement>(null);
    const length = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        const bar = ref.current!;
        // What each side was last moved to by the other: the scroll event of that move is no move of its own
        let movedBar = -1;
        let movedPage = -1;
        const same = (a: number, b: number) => Math.abs(a - b) < 1;
        const followPage = () => {
            if (same(window.scrollY, movedPage)) return;
            movedPage = -1;
            bar.scrollTop = window.scrollY;
            movedBar = bar.scrollTop;
        };
        const followBar = () => {
            if (same(bar.scrollTop, movedBar)) return;
            movedBar = -1;
            window.scrollTo(0, bar.scrollTop);
            movedPage = window.scrollY;
        };
        const measure = () => {
            length.current!.style.height = `${document.documentElement.scrollHeight - window.innerHeight + bar.clientHeight}px`;
            movedPage = -1;
            followPage();
        };
        measure();
        const sizes = new ResizeObserver(measure);
        sizes.observe(bar);
        sizes.observe(bar.parentElement!);
        window.addEventListener("scroll", followPage, { passive: true });
        bar.addEventListener("scroll", followBar, { passive: true });
        return () => {
            sizes.disconnect();
            window.removeEventListener("scroll", followPage);
            bar.removeEventListener("scroll", followBar);
        };
    }, []);

    return (
        <div className="page-scroll" ref={ref} aria-hidden tabIndex={-1}>
            <div ref={length} />
        </div>
    );
}
