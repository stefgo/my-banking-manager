// The error codes clients act on: they decide by these what comes
// next, every other error they only show with its message. The server test `errorcodes.test.ts`
// checks that the server or a connector gives each of them.

export const CLIENT_ERROR_CODES = [
    // Sign-in, session and the state of the server
    "signed_out",
    "session_locked",
    "locked",
    "not_set_up",
    // The role or the level on the account does not allow it
    "no_permission",
    "setup_expired",
    // Wrong secrets, shown at their field
    "wrong_password",
    "wrong_code",
    "code_used",
    "totp_missing",
    "wrong_recovery_key",
    // Transfers
    "confirm_required",
    "request_id_conflict",
    "transfer_running",
    // Fetching and the bank login
    "no_own_login",
    "pin_required",
    "pin_wrong",
    "consent_expired",
    "consent_needed",
    "cancelled",
    // Checked plans that are out of date
    "rule_plan_stale",
    "link_plan_stale",
] as const;

export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[number];
