import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Landmark, Plus } from "lucide-react";
import { DEFAULT_TX_SEARCH } from "../lib/search";
import { useTxHome } from "../lib/useTxHome";
import { NARROW_QUERY, useMedia } from "../lib/media";
import { ui } from "../lib/ui";
import { Ic } from "../components/icons";
import { AccountsSection, CategoriesSection } from "../shell/TreeSections";
import { PageHead } from "../components/PageHead";

/**
 * Accounts and categories on the phone, where the sidebar is hidden. Wider, the sidebar shows the
 * trees, so the page leads to the transactions.
 */
export function AccountsPage() {
    const narrow = useMedia(NARROW_QUERY);
    const navigate = useNavigate();
    const [view, setView] = useState<"acc" | "cat">("acc");
    const home = useTxHome();
    useEffect(() => {
        if (!narrow) void navigate({ to: "/transactions", search: home, replace: true });
    }, [narrow, navigate, home]);
    return (
        <>
            <PageHead icon={Landmark} title="Konten" sub="Tippen öffnet die Umsätze, langes Drücken das Menü">
                <button className="btn btn-sm" onClick={() => ui.open({ kind: "addAccount" })}>
                    <Ic icon={Plus} size={14} />
                    Konto hinzufügen
                </button>
            </PageHead>
            <div className="seg justify-self-start" role="group" aria-label="Ansicht">
                <button aria-pressed={view === "acc"} onClick={() => setView("acc")}>Konten</button>
                <button aria-pressed={view === "cat"} onClick={() => setView("cat")}>Kategorien</button>
            </div>
            <section className="panel trees-panel">
                {view === "acc" ? <AccountsSection search={DEFAULT_TX_SEARCH} title="Konten und Gruppen" /> : <CategoriesSection search={DEFAULT_TX_SEARCH} />}
            </section>
        </>
    );
}
