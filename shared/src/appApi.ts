/**
 * Level of the part of the server API the apps use (plans/app-kompatibilitaet.md). An app is built
 * for one level, taken from the contract (`info.x-mbm-app-api` in contracts/server-api.yaml); the
 * server sends its own in `GET /api/status`.
 *
 * - `level` rises with every change to what the apps call or read, also with one that breaks
 *   nothing (a new route, a new field). An app of a higher level than the server's may use what
 *   that server does not have yet: it tells the user the server is older.
 * - `min` is the lowest level the server still serves. It rises to `level` with a change that
 *   breaks apps built before it (a field gone, a field newly required in a request): such an app
 *   asks to be updated.
 *
 * Both rise at most once per release, measured against the last release.
 */
export const APP_API = { level: 1, min: 1 } as const;
