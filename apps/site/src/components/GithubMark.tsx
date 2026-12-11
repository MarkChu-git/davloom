import { Icon } from "@astryxdesign/core/Icon";
import type { SVGProps } from "react";

/**
 * GitHub's mark, from its Octicons set, in the current text color. lucide-react has no brand marks,
 * so the one link that needs GitHub's own logo carries it here.
 *
 * The mark is a solid disc that fills its whole 16 unit square, where a lucide glyph is an outline
 * drawn inside a 24 unit square with 2 units of margin. At the same size the disc looks bigger and
 * heavier than the Search icon beside it, so the view box adds one unit of margin on each side:
 * the disc is 14 px across in the 16 px icon slot, the weight of the neighbouring outlines.
 */
export const GithubGlyph = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="-1 -1 18 18" fill="currentColor" {...props}>
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
  </svg>
);

/** The mark in an Astryx icon slot, so it sits on the same line and box as every other icon. */
export const GithubMark = ({ size = "sm" }: { size?: "xsm" | "sm" | "md" | "lg" }) => (
  <Icon icon={GithubGlyph} size={size} />
);
