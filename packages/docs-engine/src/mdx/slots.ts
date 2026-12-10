// How the Markdown of an MDX page names the parts that are JSX: the build (src/node/mdxBody.ts)
// writes these marks and the page's runtime (src/mdx/components.tsx) reads them. Pure constants, so
// both sides share them without either importing the other.

/**
 * The language of the fence that stands where a block of JSX was: its body is the number of the
 * child of `DocsMdxBody` that draws it.
 */
export const MDX_SLOT_LANGUAGE = "davloommdx";

/**
 * What surrounds the number of a child of `DocsMdxBody` that stands inside a line of text (JSX or
 * an expression in a paragraph). An invisible character, so a mark left by mistake reads as nothing.
 */
export const MDX_INLINE_MARK = String.fromCodePoint(0x2064);
