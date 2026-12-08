import { colorVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { File, Folder } from "lucide-react";
import type { FileNode } from "./structure";

const styles = stylex.create({
  tree: {
    margin: 0,
    marginBlock: spacingVars["--spacing-4"],
    padding: spacingVars["--spacing-3"],
    listStyle: "none",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    borderRadius: "0.5rem",
    backgroundColor: colorVars["--color-background-muted"],
  },
  nested: {
    margin: 0,
    paddingBlock: 0,
    paddingInlineStart: spacingVars["--spacing-4"],
    listStyle: "none",
    borderInlineStart: `1px solid ${colorVars["--color-border"]}`,
    marginInlineStart: spacingVars["--spacing-2"],
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: spacingVars["--spacing-2"],
    paddingBlock: spacingVars["--spacing-1"],
    fontFamily: "var(--font-family-mono, monospace)",
    fontSize: "0.875rem",
    color: colorVars["--color-text-primary"],
  },
  glyph: { flexShrink: 0, color: colorVars["--color-icon-secondary"] },
});

const Nodes = ({ nodes, isRoot }: { nodes: readonly FileNode[]; isRoot: boolean }) => (
  <ul {...stylex.props(isRoot ? styles.tree : styles.nested)}>
    {nodes.map((node) => (
      <li key={node.name}>
        <span {...stylex.props(styles.row)}>
          {node.isFolder ? (
            <Folder size={16} aria-hidden {...stylex.props(styles.glyph)} />
          ) : (
            <File size={16} aria-hidden {...stylex.props(styles.glyph)} />
          )}
          {node.name}
        </span>
        {node.children.length === 0 ? null : <Nodes nodes={node.children} isRoot={false} />}
      </li>
    ))}
  </ul>
);

/** A tree of files and folders, as Fumadocs' Files. */
export const FileTree = ({ nodes }: { nodes: readonly FileNode[] }) => (
  <Nodes nodes={nodes} isRoot />
);
