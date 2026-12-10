// The answer to the client for a connector error in a step the client waits for (routes/bank.ts).

import { bankCodeText } from "../connectors/operations.js";
import type { ConnectorCallError } from "../connectors/client.js";
import { HttpError } from "./errors.js";

export function connectorHttpError(e: ConnectorCallError, psd2: boolean): HttpError {
    const codes = bankCodeText(e);
    const bankText = codes ? ` (${codes})` : "";
    switch (e.code) {
        case "pin_wrong":
            return psd2
                ? new HttpError(422, "pin_wrong", `${e.message} Bitte Application-ID und Schlüssel prüfen.`)
                : new HttpError(422, "pin_wrong", `Die Bank hat die PIN abgelehnt oder den Zugang gesperrt${bankText}. Bitte die PIN prüfen, bevor du es noch einmal versuchst.`);
        case "consent_expired":
            return new HttpError(409, "consent_needed", e.message);
        case "connector_unavailable":
        case "product_id_missing":
            return new HttpError(503, e.code, e.message);
        case "timeout":
            return new HttpError(504, "bank_timeout", e.message);
        case "unreachable":
        case "bank_answer_invalid":
            return new HttpError(502, "bank_unreachable", e.message);
        case "operation_unknown":
            return new HttpError(404, "operation_unknown", "Der Vorgang ist abgelaufen. Bitte noch einmal starten.");
        case "no_tan_method":
            return new HttpError(409, "no_tan_method", e.message);
        case "not_supported":
            return new HttpError(422, "not_supported", e.message);
        case "bank_error":
            return new HttpError(502, "bank_error", `Die Bank hat abgelehnt: ${e.message}`);
        default:
            return new HttpError(502, "connector_error", e.message);
    }
}
