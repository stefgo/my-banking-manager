import { StepList } from "../../components/import/StepList";

const STEPS = ["Erfassen", "Prüfen", "Freigeben"] as const;

/** Where the transfer stands: enter, check, approve. */
export const Steps = ({ at }: { at: number }) => <StepList steps={STEPS} at={at} />;

/** One line of a definition list: a label and its value. */
export function Row({ k, v }: { k: string; v: React.ReactNode }) {
    return (
        <div>
            <dt>{k}</dt>
            <dd>{v}</dd>
        </div>
    );
}
