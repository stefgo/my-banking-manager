// The account tree of the orders page: the tree of the sidebar, cut to the accounts whose orders can
// be fetched and the groups above them, without editing and without balances, under the head "Konten" as in
// the sidebar. A row filters the list beside it.

import { ChevronDown } from "lucide-react";
import { isClosed, type Account, type AccountGroup, type AccountScope } from "@mbm/shared";
import { useLocalSetting, writeLocalSetting } from "../../lib/localSettings";
import { addToScope } from "../../lib/accountScope";
import { inScope, isChosen, MAX_INDENT, treeMembers, type TreeNode } from "../../lib/tree";
import { treeRowProps, useTreeKeys } from "../../lib/treeKeys";
import { Ic, Tile } from "../../components/icons";

interface TreeProps {
    nodes: TreeNode[];
    scope: AccountScope;
    onPick: (scope: AccountScope) => void;
}

/** Ctrl or Cmd adds a row to what is picked, or takes it out. */
export function OrderTree({ nodes, scope, onPick }: TreeProps) {
    const keys = useTreeKeys("Konten");
    const { groups, accounts } = treeMembers(nodes);
    // A click on the one row picked takes it out again, so nothing is picked
    const pick = (key: AccountScope, add: boolean) => onPick(add ? addToScope(scope, key, groups, accounts) : scope === key ? "all" : key);
    return (
        <div className="sb-sec split-tree">
            <div className="sb-head">
                <span className="sb-title">Konten</span>
            </div>
            <div className="tree order-tree" {...keys}>
                <Rows nodes={nodes} depth={0} scope={scope} groups={groups} accounts={accounts} pick={pick} />
            </div>
        </div>
    );
}

function Rows({ nodes, depth, scope, groups, accounts, pick }: { nodes: TreeNode[]; depth: number; scope: AccountScope; groups: AccountGroup[]; accounts: Account[]; pick: (key: AccountScope, add: boolean) => void }) {
    return (
        <>
            {nodes.map((n) =>
                n.kind === "group" ? (
                    <GroupRow key={`g${n.group.id}`} node={n} depth={depth} scope={scope} groups={groups} accounts={accounts} pick={pick} />
                ) : (
                    <AccountRow key={`a${n.account.id}`} account={n.account} depth={depth} scope={scope} groups={groups} accounts={accounts} pick={pick} />
                ),
            )}
        </>
    );
}

function GroupRow({ node, depth, scope, groups, accounts, pick }: { node: Extract<TreeNode, { kind: "group" }>; depth: number; scope: AccountScope; groups: AccountGroup[]; accounts: Account[]; pick: (key: AccountScope, add: boolean) => void }) {
    const g = node.group;
    const key = `group:${g.id}` as AccountScope;
    // Open and closed groups are the same as in the sidebar
    const collapsedGroups = useLocalSetting("collapsedGroups");
    const collapsed = collapsedGroups.includes(g.id);
    const toggle = () => writeLocalSetting("collapsedGroups", collapsed ? collapsedGroups.filter((x) => x !== g.id) : [...collapsedGroups, g.id]);
    const current = isChosen(key, scope);
    return (
        <>
            <div
                {...treeRowProps({ key, tree: null, level: depth + 1, expanded: !collapsed, selected: current, pick: (add) => pick(key, add) })}
                className={`tr tr-g ${current ? "current" : inScope(key, scope, groups, accounts) ? "inscope" : ""}`}
                style={{ "--d": Math.min(depth, MAX_INDENT) } as React.CSSProperties}
            >
                <span className="tr-main">
                    <button className="tw" aria-expanded={!collapsed} aria-label={`${g.name} auf- oder zuklappen`} onClick={toggle} tabIndex={-1}>
                        <Ic icon={ChevronDown} size={14} />
                    </button>
                    <Tile icon={g.icon} color={g.color} />
                    <button className="tr-name" tabIndex={-1}>
                        {g.name}
                    </button>
                </span>
            </div>
            {!collapsed && <Rows nodes={node.children} depth={depth + 1} scope={scope} groups={groups} accounts={accounts} pick={pick} />}
        </>
    );
}

function AccountRow({ account: a, depth, scope, groups, accounts, pick }: { account: Account; depth: number; scope: AccountScope; groups: AccountGroup[]; accounts: Account[]; pick: (key: AccountScope, add: boolean) => void }) {
    const key = `account:${a.id}` as AccountScope;
    const current = isChosen(key, scope);
    return (
        <div
            {...treeRowProps({ key, tree: null, level: depth + 1, selected: current, pick: (add) => pick(key, add) })}
            className={`tr tr-a ${isClosed(a) ? "closed" : ""} ${current ? "current" : inScope(key, scope, groups, accounts) ? "inscope" : ""}`}
            style={{ "--d": Math.min(depth, MAX_INDENT) } as React.CSSProperties}
        >
            <span className="tr-main">
                {/* With groups around, the symbol lines up with theirs behind the toggle */}
                {groups.length > 0 && <span className="tw ph" aria-hidden="true" />}
                <Tile icon={a.icon} color={a.color} />
                <span className="tr-txt">
                    <b>{a.name}</b>
                    {isClosed(a) && <span className="sr-only">, aufgelöst</span>}
                </span>
            </span>
        </div>
    );
}
