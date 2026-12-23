// Reading an answer from outside with an upper bound: a bad address could send without end.

/** More than any answer of a bank should hold; one that does is not read to its end. */
export const MAX_ANSWER_BYTES = 20 * 1024 * 1024;

export class AnswerTooLargeError extends Error {
    constructor() {
        super("The answer is too large");
        this.name = "AnswerTooLargeError";
    }
}

/** The body of an answer; ends the connection and throws AnswerTooLargeError beyond `maxBytes` (counted unpacked). */
export async function readAnswer(res: Pick<Response, "body">, maxBytes = MAX_ANSWER_BYTES): Promise<Buffer> {
    if (!res.body) return Buffer.alloc(0);
    const chunks: Uint8Array[] = [];
    let size = 0;
    // Leaving the loop early cancels the body, which closes the connection
    for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
        size += chunk.byteLength;
        if (size > maxBytes) throw new AnswerTooLargeError();
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}
