// Limits of inputs that the schemas check and the forms of the clients enforce while typing, so both
// say the same. Further limits: INFO_LIMITS, RULE_FIELD_LIMITS.

import { TXQUERY_MAX_LENGTH } from "./txquery.js";

/** Least length of a password. */
export const PASSWORD_MIN = 12;

/** Longest texts, in characters. */
export const TEXT_LIMITS = {
    /** Name of a rule or an import format. */
    name: 80,
    /** Name of a topic of rules. */
    ruleTopic: 60,
    /** Search of a rule, and the searches of its actions: as long as any search. */
    query: TXQUERY_MAX_LENGTH,
    /** Pattern of a step that extracts values. */
    pattern: 200,
    /** Separator of a step that splits a value. */
    separator: 40,
    /** Fixed text before or after a keyword. */
    keywordAffix: 20,
    /** One keyword. */
    keyword: 60,
    /** Text a rule removes or replaces. */
    editText: 200,
    /** Text a rule sets or puts in. */
    editValue: 400,
    /** Column delimiter and separator of category paths of an import format. */
    delimiter: 10,
    /** One word that marks a pending booking in a file. */
    pendingWord: 40,
} as const;

/** Most words that mark a pending booking in a file. */
export const PENDING_WORDS_MAX = 10;
