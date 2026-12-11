import { Markdown } from "@astryxdesign/core/Markdown";
import { createContext, use, useMemo, type ReactNode } from "react";
import { CODE_LANGUAGES, DocCode } from "../code/DocCode";
import { Graph } from "../diagram/Graph";
import { MermaidView } from "../mermaid/MermaidView";
import { MERMAID_LANGUAGE } from "../mermaid/detect";
import { useEngineT } from "../i18n/context";
import { Accordions } from "./Accordions";
import { CardGrid } from "./CardGrid";
import { Callout, calloutKindOf } from "./Callout";
import { useMarkdownExtension } from "./extension";
import { FileTree } from "./FileTree";
import { InlineToc } from "./InlineToc";
import { HeadingLink } from "./HeadingLink";
import { MathView } from "./MathView";
import { InExample, useResolveLinks } from "./pageContext";
import { PersistedTabs } from "./PersistedTabs";
import { prepare, SLOT_LANGUAGE, type Block, type CodeSpec, type Prepared } from "./prepare";
import { StepList } from "./StepList";
import { ZoomImage } from "./ZoomImage";
import { parseCards, parseFiles, splitSteps } from "./structure";

/** A fenced block of a page, with what its info string asked for. */
const CodeView = ({ spec }: { spec: CodeSpec }) =>
  spec.lang === "dot" || spec.lang === "graphviz" ? (
    <Graph source={spec.code} label={spec.title} />
  ) : spec.lang === MERMAID_LANGUAGE ? (
    <MermaidView source={spec.code} title={spec.title} />
  ) : (
    <DocCode
      code={spec.code}
      language={spec.lang === "" ? undefined : spec.lang}
      title={spec.title}
      lines={spec.lines}
      lineNumbers={spec.lineNumbers}
      diff={spec.diff}
      wrap={spec.wrap}
      startLine={spec.startLine}
      noCopy={spec.noCopy}
    />
  );

/** The directives inside a container's body, by name: `tab`s in `tabs`, `accordion`s in `accordions`. */
const childrenNamed = (body: string, name: string) => {
  const inner = prepare(body);
  return inner.blocks.flatMap((block) =>
    block.kind === "directive" && block.name === name ? [block] : [],
  );
};

/** A Markdown example: its result first, and its Markdown a tab away, written once in the page. */
const ExampleView = ({ code }: { code: string }) => {
  const t = useEngineT();
  const resolveLinks = useResolveLinks();
  return (
    <PersistedTabs
      group="doc-example"
      items={[
        {
          label: t("doc.example.preview"),
          content: (
            <InExample value>
              <DocMarkdown source={resolveLinks(code)} />
            </InExample>
          ),
        },
        { label: t("doc.example.markdown"), content: <DocCode code={code} language="md" /> },
      ]}
    />
  );
};

const BlockView = ({ block }: { block: Block }) => {
  if (block.kind === "code") return <CodeView spec={block.spec} />;
  if (block.kind === "example") return <ExampleView code={block.code} />;
  if (block.kind === "math") return <MathView value={block.code} display="block" />;
  if (block.kind === "files") return <FileTree nodes={block.nodes} />;
  if (block.kind === "codegroup") {
    return (
      <PersistedTabs
        group={block.items[0]?.group ?? block.items.map((item) => item.tab ?? item.lang).join("|")}
        items={block.items.map((item) => ({
          label: item.tab ?? item.lang,
          content: <CodeView spec={item} />,
        }))}
      />
    );
  }
  const { name, attrs, body } = block;
  const kind = calloutKindOf(name);
  if (kind !== undefined) {
    return (
      <Callout kind={kind} title={attrs["title"]}>
        <DocMarkdown source={body} />
      </Callout>
    );
  }
  switch (name) {
    case "cards":
      return <CardGrid items={parseCards(body)} />;
    case "tabs": {
      const tabs = childrenNamed(body, "tab");
      const items = tabs.map((tab, index) => ({
        label: tab.attrs["title"] ?? `Tab ${index + 1}`,
        content: <DocMarkdown source={tab.body} />,
      }));
      return (
        <PersistedTabs
          group={attrs["group"] ?? items.map((item) => item.label).join("|")}
          items={items}
        />
      );
    }
    case "steps": {
      const inner = prepare(body);
      const { intro, steps } = splitSteps(inner.markdown);
      return (
        <>
          {intro === "" ? null : (
            <DocMarkdown prepared={{ markdown: intro, blocks: inner.blocks }} />
          )}
          <StepList
            steps={steps.map((step) => (
              <DocMarkdown
                key={step.title}
                prepared={{
                  markdown: `${"#".repeat(step.level)} ${step.title}\n\n${step.markdown}`,
                  blocks: inner.blocks,
                }}
              />
            ))}
          />
        </>
      );
    }
    case "accordions":
    case "accordion": {
      const items = name === "accordion" ? [block] : childrenNamed(body, "accordion");
      return (
        <Accordions
          type={attrs["type"] === "single" ? "single" : "multiple"}
          items={items.map((item, index) => ({
            title: item.attrs["title"] ?? `Section ${index + 1}`,
            open: item.attrs["open"] === "true",
            content: <DocMarkdown source={item.body} />,
          }))}
        />
      );
    }
    case "files":
      return <FileTree nodes={parseFiles(body)} />;
    case "toc":
      return <InlineToc />;
    default:
      // A container this site has no component for shows its text, so nothing written is lost.
      return <DocMarkdown source={body} />;
  }
};

const BlocksContext = createContext<readonly Block[]>([]);

/** What the renderer's code slot draws: a block of the page when the fence is a slot, else the code. */
const Slot = ({ code, language }: { code: string; language?: string }) => {
  const blocks = use(BlocksContext);
  const { renderCode } = useMarkdownExtension();
  const block = language === SLOT_LANGUAGE ? blocks[Number.parseInt(code, 10)] : undefined;
  // A fence an extension draws, as it was written or as `prepare` placed it.
  const fence = block?.kind === "code" ? block.spec : { code, lang: language };
  const own = renderCode?.(fence.code, fence.lang);
  if (own !== undefined) return own;
  return block === undefined ? (
    <DocCode code={code} language={language} />
  ) : (
    <BlockView block={block} />
  );
};

const COMPONENTS = { code: Slot, math: MathView, image: ZoomImage, heading: HeadingLink };

/**
 * The Markdown of a page of the documentation, with what Fumadocs' MDX has beyond Markdown: callouts,
 * cards, tabs, steps, accordions, a file tree, and code blocks with a title, numbered or marked
 * lines and diffs. `prepared` is for a part of a page that was cut from one already prepared.
 */
export const DocMarkdown = ({
  source,
  prepared,
}: {
  source?: string;
  prepared?: Prepared;
}): ReactNode => {
  const page = useMemo(() => prepared ?? prepare(source ?? ""), [prepared, source]);
  const { inlinePlugins } = useMarkdownExtension();
  return (
    <BlocksContext value={page.blocks}>
      <Markdown
        contentWidth="100%"
        // A bare address or email becomes a link, as GitHub-Flavored Markdown has it (Fumadocs too).
        autolink="gfm"
        codeLanguages={CODE_LANGUAGES}
        components={COMPONENTS}
        inlinePlugins={inlinePlugins}
      >
        {page.markdown}
      </Markdown>
    </BlocksContext>
  );
};
