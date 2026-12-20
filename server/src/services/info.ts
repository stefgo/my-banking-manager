import type { AccountInfo, Info, InfoAttribute, InfoDate } from "@mbm/shared";

/** The two columns that hold the own information of an account, a group or a category. */
export interface InfoColumns {
    info_attributes: string;
    info_notes: string;
}

export const readInfo = (r: InfoColumns): Info => ({ attributes: JSON.parse(r.info_attributes) as InfoAttribute[], notes: r.info_notes });

/** Column values for an update: the new information, else what the row has. */
export const infoValues = (row: InfoColumns, info: Info | undefined): [string, string] =>
    info ? [JSON.stringify(info.attributes.map(({ key, value }) => ({ key, value }))), info.notes] : [row.info_attributes, row.info_notes];

/** Accounts and groups also hold dates. */
export interface AccountInfoColumns extends InfoColumns {
    info_dates: string;
}

/** Dates stored before `balance` existed carry a fixed amount or none. */
export const readAccountInfo = (r: AccountInfoColumns): AccountInfo => ({
    ...readInfo(r),
    dates: (JSON.parse(r.info_dates) as (Omit<InfoDate, "balance"> & { balance?: boolean })[]).map((d) => ({ ...d, balance: d.balance ?? false })),
});

/** Dates are kept sorted by date; the same day keeps the given order. */
export const sortDates = (dates: InfoDate[]): InfoDate[] => [...dates].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

/** Column values for an update of an account or a group: attributes, notes, dates. */
export const accountInfoValues = (row: AccountInfoColumns, info: AccountInfo | undefined): [string, string, string] =>
    info
        ? [...infoValues(row, info), JSON.stringify(sortDates(info.dates).map(({ key, date, amount, balance }) => ({ key, date, amount, balance })))]
        : [row.info_attributes, row.info_notes, row.info_dates];
