import { Code } from "@astryxdesign/core/CodeBlock";
import { Link } from "@astryxdesign/core/Link";
import {
  Children,
  Fragment,
  isValidElement,
  useMemo,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";
import { Accordions as AccordionGroup } from "../markdown/Accordions";
import { Callout as Box, isCalloutKind, type CalloutKind } from "../markdown/Callout";
import { CardGrid } from "../markdown/CardGrid";
import { DocMarkdown } from "../markdown/DocMarkdown";
import { MarkdownExtensionProvider, type MarkdownExtension } from "../markdown/extension";
import { FileTree } from "../markdown/FileTree";
import { InlineToc } from "../markdown/InlineToc";
import { useResolveLinks } from "../markdown/pageContext";
import { PersistedTabs } from "../markdown/PersistedTabs";
import { StepList } from "../markdown/StepList";
import type { CardItem, FileNode } from "../markdown/structure";
import { ZoomImage } from "../markdown/ZoomImage";
import { MDX_INLINE_MARK, MDX_SLOT_LANGUAGE } from "./slots";

// The components an MDX page can name, and what draws its Markdown. The names and props follow
// Fumadocs UI's (`defaultMdxComponents`, `Callout`, `Cards`, `Tabs`, `Steps`, `Accordions`,
// `Files`; fumadocs-ui, MIT, apps/site/THIRD_PARTY.md), so a page written for Fumadocs reads here
// too; each draws with the component that draws the same block of a Markdown page, so the two look
// the same.

/** The elements of a component's children, without the line breaks MDX keeps between them. */
const elementsOf = <P = Record<string, unknown>,>(children: ReactNode): ReactElement<P>[] =>
  Children.toArray(children).filter((child) => isValidElement<P>(child));

/** What a child of a group (a `Tab`, a `Step`, a `Folder`) may have: what it holds. */
interface Holds {
  readonly children?: ReactNode;
}

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : typeof value === "number" ? String(value) : undefined;

/** The address a link of the page goes to, resolved as the links of its Markdown are. */
export const resolveHref = (resolveLinks: (markdown: string) => string, href: string): string => {
  const link = resolveLinks(`[x](${href})`);
  return link.startsWith("[x](") && link.endsWith(")") ? link.slice(4, -1) : href;
};

/**
 * A run of the page's Markdown, drawn by the engine's Markdown renderer, with the JSX the build
 * took out of it (`src/node/mdxBody.ts`) drawn back where each piece was: `children` are those
 * pieces, in order. Its links are resolved as the page's are.
 */
export const DocsMdxBody = ({ markdown, children }: { markdown: string; children?: ReactNode }) => {
  const resolveLinks = useResolveLinks();
  const source = useMemo(() => resolveLinks(markdown), [resolveLinks, markdown]);
  const extension = useMemo((): MarkdownExtension => {
    const slots = elementsOf(children);
    return {
      renderCode: (code, language) =>
        language === MDX_SLOT_LANGUAGE ? (slots[Number(code)] ?? null) : undefined,
      inlinePlugins: [
        {
          pattern: new RegExp(`${MDX_INLINE_MARK}(\\d+)${MDX_INLINE_MARK}`, "g"),
          render: (match, key) => <Fragment key={key}>{slots[Number(match[1])]}</Fragment>,
        },
      ],
    };
  }, [children]);
  return (
    <MarkdownExtensionProvider value={extension}>
      <DocMarkdown source={source} />
    </MarkdownExtensionProvider>
  );
};

/** One piece of JSX in a run of Markdown: what `DocsMdxBody` draws in its place. */
export const DocsMdxSlot = ({ children }: { children?: ReactNode }) => <>{children}</>;

/** Fumadocs' names of the kinds of a callout, and this engine's. */
const CALLOUT_ALIASES: Readonly<Record<string, CalloutKind>> = {
  warn: "warning",
  error: "danger",
  idea: "tip",
};

/**
 * A boxed note: `<Callout type="warn" title="Before you start">…</Callout>`. `type` (or `kind`) is
 * one of `note`, `info`, `tip`, `important`, `warning`, `danger` and `success`, or Fumadocs'
 * `warn`, `error` and `idea`; any other is `info`, as Fumadocs' default is.
 */
export const Callout = ({
  type,
  kind,
  title,
  children,
}: {
  type?: string;
  kind?: string;
  title?: string;
  children?: ReactNode;
}) => {
  const name = kind ?? type ?? "info";
  const resolved = CALLOUT_ALIASES[name] ?? name;
  return (
    <Box kind={isCalloutKind(resolved) ? resolved : "info"} title={title}>
      {children}
    </Box>
  );
};

/** The props of one card: Fumadocs' `Card`, with `description` as inline Markdown. */
export interface CardProps {
  readonly title: string;
  readonly href?: string;
  readonly description?: string;
  readonly children?: ReactNode;
}

const CardsView = ({ cards }: { cards: readonly CardProps[] }) => {
  const resolveLinks = useResolveLinks();
  const items = cards.map((card): CardItem => ({
    title: card.title,
    href: card.href === undefined ? undefined : resolveHref(resolveLinks, card.href),
    description: card.description ?? "",
    content: card.children,
  }));
  return <CardGrid items={items} />;
};

/** A grid of `Card`s, each a link when it has an `href`. */
export const Cards = ({ children }: { children?: ReactNode }) => (
  <CardsView cards={elementsOf<CardProps>(children).map((child) => child.props)} />
);

/** One card; outside `Cards` it is a grid of one. */
export const Card = (props: CardProps) => <CardsView cards={[props]} />;

/**
 * Tabs: `<Tabs><Tab title="npm">…</Tab><Tab title="pnpm">…</Tab></Tabs>`. A tab's name is its
 * `title`, its `value` or the entry at its place in `items`, as in Fumadocs. Tabs with the same
 * names, or the same `group` (or `groupId`), open on the same tab, on this page and the next.
 */
export const Tabs = ({
  items: names,
  group,
  groupId,
  children,
}: {
  items?: readonly string[];
  group?: string;
  groupId?: string;
  children?: ReactNode;
}) => {
  const items = elementsOf<Holds & Record<string, unknown>>(children).map((child, index) => ({
    label:
      text(child.props["title"]) ??
      text(child.props["value"]) ??
      names?.[index] ??
      `Tab ${index + 1}`,
    content: child.props.children,
  }));
  return (
    <PersistedTabs
      group={group ?? groupId ?? items.map((item) => item.label).join("|")}
      items={items}
    />
  );
};

/** One tab of `Tabs`; outside them it shows its content. */
export const Tab = ({ children }: { title?: string; value?: string; children?: ReactNode }) => (
  <>{children}</>
);

/** Numbered steps joined by a line. Each `Step` starts with its heading, `### Title`. */
export const Steps = ({ children }: { children?: ReactNode }) => (
  <StepList steps={elementsOf<Holds>(children).map((child) => child.props.children)} />
);

/** One step of `Steps`; outside them it shows its content. */
export const Step = ({ children }: { children?: ReactNode }) => <>{children}</>;

interface AccordionProps {
  readonly title?: string;
  /** Open when the page loads. `defaultOpen` is the same. */
  readonly open?: boolean;
  readonly defaultOpen?: boolean;
  readonly children?: ReactNode;
}

const accordionItem = (props: AccordionProps, index: number) => ({
  title: props.title ?? `Section ${index + 1}`,
  open: props.open === true || props.defaultOpen === true,
  content: props.children,
});

/** Sections that open and close; `type="single"` keeps one open at a time. */
export const Accordions = ({
  type,
  children,
}: {
  type?: "single" | "multiple";
  children?: ReactNode;
}) => (
  <AccordionGroup
    type={type === "single" ? "single" : "multiple"}
    items={elementsOf<AccordionProps>(children).map((child, index) =>
      accordionItem(child.props, index),
    )}
  />
);

/** One section of `Accordions`; outside them it is a group of one. */
export const Accordion = (props: AccordionProps) => (
  <AccordionGroup items={[accordionItem(props, 0)]} />
);

/** The nodes of a file tree, from `Folder` and `File` elements. */
const fileNodes = (children: ReactNode): FileNode[] =>
  elementsOf<Holds & Record<string, unknown>>(children).map((child) => ({
    name: text(child.props["name"]) ?? "",
    isFolder: child.type === Folder,
    children: fileNodes(child.props.children),
  }));

/** A tree of files: `<Files><Folder name="src"><File name="index.ts" /></Folder></Files>`. */
export const Files = ({ children }: { children?: ReactNode }) => (
  <FileTree nodes={fileNodes(children)} />
);

/** A folder of `Files`; outside them it is a tree of its own. */
export const Folder = ({
  name,
  children,
}: {
  name: string;
  defaultOpen?: boolean;
  children?: ReactNode;
}) => <FileTree nodes={[{ name, isFolder: true, children: fileNodes(children) }]} />;

/** A file of `Files`; outside them it is a tree of its own. */
export const File = ({ name }: { name: string }) => (
  <FileTree nodes={[{ name, isFolder: false, children: [] }]} />
);

/** The headings of the page as a list that opens and closes (Fumadocs' `InlineTOC`). */
export const InlineTOC = () => <InlineToc />;

/** A link written inside a component's line of text, resolved as the page's links are. */
const MdxLink = ({ href, children }: ComponentProps<"a">) => {
  const resolveLinks = useResolveLinks();
  return (
    <Link href={href === undefined ? undefined : resolveHref(resolveLinks, href)}>{children}</Link>
  );
};

/** Inline code inside a component's line of text, drawn as the Markdown renderer draws it. */
const MdxCode = ({ children }: ComponentProps<"code">) => <Code>{children}</Code>;

/** An image inside a component's line of text: it opens larger, as the page's images do. */
const MdxImage = ({ src, alt }: ComponentProps<"img">) => (
  <ZoomImage src={typeof src === "string" ? src : ""} alt={alt ?? ""} />
);

/**
 * Every name an MDX page can use, as Fumadocs' `defaultMdxComponents` is: the blocks above, and
 * the elements MDX itself writes for the Markdown inside a component's line of text. The rest of a
 * page's Markdown is drawn by `DocsMdxBody`, so it needs no element here.
 */
export const mdxComponents = {
  DocsMdxBody,
  DocsMdxSlot,
  Callout,
  Cards,
  Card,
  Tabs,
  Tab,
  Steps,
  Step,
  Accordions,
  Accordion,
  Files,
  Folder,
  File,
  InlineTOC,
  a: MdxLink,
  code: MdxCode,
  img: MdxImage,
};

export type MdxComponents = typeof mdxComponents;

/**
 * What a compiled page calls for its components (MDX's `providerImportSource`): the engine's map.
 * A host with components of its own names its own module in `docsMdx`, whose `useMDXComponents`
 * returns `{ ...mdxComponents, ...its own }`.
 */
export const useMDXComponents = (): MdxComponents => mdxComponents;
