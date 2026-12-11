import { defineDocsSite } from "@davloom/docs-engine/site";
import { ZH_GROUPS, ZH_PAGES } from "./i18n/messages/pages";
import { REPOSITORY_URL, SITE_URL, identity, type Locale } from "./identity";

// What this website is, as the engine's `defineDocsSite` takes it: its name and address, its two
// languages, and its documentation's pages in the order of the sidebar. Pure data, so the build
// scripts and vite.config.ts import it too; the engine computes the rest (see content/nav.ts).

export { REPOSITORY_URL, SITE_URL, type Locale };

// Files under docs/ are the project's own documents, read as they are; files under
// apps/site/content/ are written for the site. The internal documents (CI, the phase 0
// measurements, the release notes) stay out.
export const site = defineDocsSite<Locale>({
  ...identity,
  // The Chinese files have the path of the English below apps/site/content/zh-CN, so docs/api.md is
  // read as apps/site/content/zh-CN/docs/api.md and apps/site/content/intro.md as
  // apps/site/content/zh-CN/intro.md. The documents under docs/ stay English, as the project's
  // rules say; their translations are site content.
  translationsRoot: "apps/site/content",
  translations: { "zh-CN": { groups: ZH_GROUPS, pages: ZH_PAGES } },
  repository: { url: REPOSITORY_URL },
  groups: [
    {
      title: "Get started",
      pages: [
        {
          slug: "",
          file: "apps/site/content/introduction.md",
          label: "Introduction",
          description: "What Davloom is, what it speaks and where it runs.",
        },
        {
          slug: "quickstart",
          file: "apps/site/content/quickstart.md",
          label: "Setup guide",
          description:
            "A quickstart: deploy Davloom on Cloudflare's free plan or with Docker, then create your account.",
        },
        {
          slug: "connect",
          file: "apps/site/content/connect.md",
          label: "Connect your device",
          description:
            "Open Davloom as a drive in Finder, Windows Explorer, rclone or Linux, using an API Key.",
        },
      ],
    },
    {
      title: "Install and run",
      pages: [
        {
          slug: "deployment/cloudflare",
          file: "docs/deployment/cloudflare.md",
          label: "Deploy on Cloudflare",
          description:
            "Deploy with the button or by hand, and the limits of Cloudflare's free plan.",
        },
        {
          slug: "deployment/docker",
          file: "docs/deployment/docker.md",
          label: "Docker",
          description:
            "Run it on your own machine with Docker, keeping files in any S3-compatible store.",
        },
        {
          slug: "deployment/migration",
          file: "docs/deployment/migration.md",
          label: "Move to another host",
          description:
            "Export your Davloom data from Cloudflare or Docker and import it into the other.",
        },
        { separator: "For maintainers" },
        {
          slug: "deployment/release",
          file: "docs/deployment/release.md",
          label: "Releases and rollback",
          description:
            "For maintainers: how a new version is tagged, published and undone if it breaks.",
        },
      ],
    },
    {
      title: "How it works",
      pages: [
        {
          slug: "architecture",
          file: "docs/architecture/overview.md",
          label: "Architecture",
          description: "How Davloom is built: its parts and how they connect.",
        },
        {
          slug: "languages",
          file: "docs/i18n.md",
          label: "Dashboard languages",
          description: "How the Dashboard chooses between English and Simplified Chinese.",
        },
      ],
    },
    {
      title: "For contributors",
      pages: [
        {
          // A folder of the sidebar: its title opens the first guide, and it folds away on the
          // pages outside it.
          title: "Writing the docs",
          icon: "pen",
          index: {
            slug: "writing",
            file: "apps/site/content/writing.md",
            label: "Writing the docs",
            description: "The blocks a page can hold: callouts, cards, tabs, steps and accordions.",
          },
          pages: [
            {
              slug: "writing/code",
              file: "apps/site/content/writing-code.md",
              label: "Files and code blocks",
              description:
                "File trees, and code blocks with a title, line numbers, marked lines and diffs.",
            },
            {
              slug: "writing/diagrams",
              file: "apps/site/content/writing-diagrams.md",
              label: "Diagrams and math",
              description:
                "Diagrams drawn from text (DOT and Mermaid), formulas (KaTeX) and a table of contents inside a page.",
            },
            {
              slug: "writing/mdx",
              file: "apps/site/content/writing-mdx.mdx",
              label: "Writing in MDX",
              description:
                "Pages written in MDX, Markdown with React components: what to write and what it costs.",
            },
            {
              slug: "writing/layout",
              file: "apps/site/content/writing-layout.md",
              label: "Sidebar, pages and languages",
              description:
                "How the documentation's sidebar, top bar, page frame, color mode and languages are set up.",
            },
          ],
        },
      ],
    },
    {
      title: "Reference",
      pages: [
        {
          slug: "api",
          file: "docs/api.md",
          label: "Management API guide",
          description:
            "The API the Dashboard uses: how to call it, download its OpenAPI document and read its error codes.",
        },
        {
          slug: "security",
          file: "docs/security.md",
          label: "Security",
          description:
            "What Davloom does to keep your files and keys safe, and the tests that check it.",
        },
        { label: "Source code on GitHub", href: REPOSITORY_URL, icon: "github" },
      ],
    },
  ],
});
