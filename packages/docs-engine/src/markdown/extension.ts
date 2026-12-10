import type { MarkdownInlinePlugin } from "@astryxdesign/core/Markdown";
import { createContext, use, type ReactNode } from "react";

/**
 * What a part of a page may add to the Markdown renderer below it, for a source that is not plain
 * Markdown: an MDX page puts the parts that are JSX in fences and in marks inside its Markdown, and
 * draws them through this. Without a provider nothing is added, so a Markdown page renders as it
 * would without this seam.
 */
export interface MarkdownExtension {
  /** Draws a fence, or returns `undefined` to leave it to the renderer. */
  readonly renderCode?: (code: string, language: string | undefined) => ReactNode | undefined;
  /** Draws marks inside the text (Astryx's `inlinePlugins`). */
  readonly inlinePlugins?: MarkdownInlinePlugin[];
}

const ExtensionContext = createContext<MarkdownExtension>({});

/** Gives the Markdown renderer below it a `MarkdownExtension`. */
export const MarkdownExtensionProvider = ExtensionContext.Provider;

export const useMarkdownExtension = (): MarkdownExtension => use(ExtensionContext);
