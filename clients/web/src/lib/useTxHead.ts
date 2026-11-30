import { readLocalSetting, useLocalSetting, writeLocalSetting } from "./localSettings";
import type { TxViewKey } from "./search";
import { headOf, withHead, type TxHead } from "./txHead";

/** What the head shows in one view, and how to change it there; other views keep theirs. */
export function useTxHead(view: TxViewKey): [TxHead, (patch: Partial<TxHead>) => void] {
    const head = headOf(useLocalSetting("txHeads"), view);
    return [head, (patch) => writeLocalSetting("txHeads", withHead(readLocalSetting("txHeads"), view, patch))];
}
