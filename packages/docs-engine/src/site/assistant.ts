// The addresses that hand a page to an assistant, apart from the navigation so that a page that
// links to an assistant loads no more than these.

/** What an assistant is asked about a page by default: to read it, at its address. */
export const askAbout = (url: string): string => `Read ${url} so I can ask questions about it.`;

/**
 * The address that opens an assistant with a prompt. ChatGPT takes the prompt in `prompt`; it
 * redirects the older `q` to it, and that redirect can lose the text (Fumadocs moved its link to
 * `prompt` for this reason).
 */
export const assistantHref = (assistant: "claude" | "chatgpt", prompt: string): string =>
  assistant === "claude"
    ? `https://claude.ai/new?${new URLSearchParams({ q: prompt })}`
    : `https://chatgpt.com/?${new URLSearchParams({ prompt, hints: "search" })}`;
