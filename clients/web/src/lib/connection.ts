/** Whether what goes to this address can be read on the way: HTTP to anything but the own machine. */
export function isUnencrypted({ protocol, hostname }: Pick<Location, "protocol" | "hostname">): boolean {
    return protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}
