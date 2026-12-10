// Use cases of the profile: settings per client and the cards of the overview.

import type { Change } from "../services/change.js";
import * as profile from "../services/profile.js";

type SettingArgs = Parameters<typeof profile.writeSetting>;

export function setSetting(c: Change, userId: number, client: SettingArgs[2], key: SettingArgs[3], value: unknown) {
    profile.writeSetting(c.db, userId, client, key, value);
    c.touchProfile();
}

export function createCard(c: Change, userId: number, input: Parameters<typeof profile.createCard>[2]) {
    c.touchProfile();
    return profile.createCard(c.db, userId, input);
}

export function updateCard(c: Change, userId: number, id: number, input: Parameters<typeof profile.updateCard>[3]) {
    c.touchProfile();
    return profile.updateCard(c.db, userId, id, input);
}

export function deleteCard(c: Change, userId: number, id: number): void {
    profile.deleteCard(c.db, userId, id);
    c.touchProfile();
}

export function orderCards(c: Change, userId: number, ids: number[]): void {
    profile.orderCards(c.db, userId, ids);
    c.touchProfile();
}

export function resetCards(c: Change, userId: number) {
    c.touchProfile();
    return profile.resetCards(c.db, userId);
}
