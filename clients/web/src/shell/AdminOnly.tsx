import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { Empty } from "../components/common";
import { useIsAdmin } from "../lib/rights";

/** A page only administrators have; a member gets here by an old link. */
export function AdminOnly({ children }: { children: ReactNode }) {
    if (useIsAdmin()) return children;
    return (
        <section className="panel">
            <Empty icon={ShieldCheck} title="Nur für Verwalter" text="Regeln, Kategorien, Verknüpfungen und Importformate pflegt ein Verwalter dieser MBM-Installation." />
        </section>
    );
}
