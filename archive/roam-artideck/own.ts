// Pure names and helpers shared by roam-artideck's facets and tests (never imported by other plugins).

/** The environment variable the agent's Artideck commands carry this session's id in. */
export const ARTIDECK_CHAT_ENV = "ARTIDECK_CHAT_ID";

/** The environment variable the agent's Artideck commands carry this turn's id in. */
export const ARTIDECK_TURN_ENV = "ARTIDECK_TURN_ID";

/** `value` quoted for a POSIX shell's single quotes. */
export function shellQuote(value: string): string {
	return `'${value.replaceAll("'", "'\\''")}'`;
}

/** Whether `command` mentions one of Artideck's commands or paths. */
export function mentionsArtideck(command: string): boolean {
	return /\b(?:adeck|artideck|ryugi)\b/i.test(command);
}

/**
 * `command` with the session's Artideck identity exported before it when the command mentions Artideck; commands that
 * do not mention Artideck are unchanged, and a command that already exports `ARTIDECK_CHAT_ID` is left as it is.
 */
export function withArtideckEnv(command: string, session: string, turn: string): string {
	if (!mentionsArtideck(command)) return command;
	if (/(?:^|[;\n])\s*export\s+ARTIDECK_CHAT_ID=/.test(command)) return command;
	return `export ${ARTIDECK_CHAT_ENV}=${shellQuote(session)} ${ARTIDECK_TURN_ENV}=${shellQuote(turn)};\n${command}`;
}
