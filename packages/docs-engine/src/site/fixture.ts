import { createDocsContent } from "../content/content";
import { createSeo } from "../seo/seo";
import { defineDocsSite } from "./config";
import { createHead } from "./head";
import { createSiteNav } from "./nav";

// A tiny site with two languages and five pages, for the tests of everything a host's description
// drives: it names nothing of any real site, so a test that passes on it shows the engine needs
// nothing but the description and the Markdown.

export type TinyLocale = "en" | "pt-BR";

/** The tiny site as `defineDocsSite` takes it. */
export const tinySite = defineDocsSite<TinyLocale>({
  name: "Tinydocs",
  origin: "https://tiny.example",
  languages: {
    default: "en",
    list: [
      { tag: "en", segment: "", name: "English", ogLocale: "en_US" },
      { tag: "pt-BR", segment: "pt", name: "Português", ogLocale: "pt_BR" },
    ],
    storageKey: "tiny-language",
  },
  translationsRoot: "content",
  translations: {
    "pt-BR": {
      groups: { Start: "Começar", Guide: "Guia" },
      pages: {
        "content/index.md": { label: "Início", description: "O que é Tinydocs." },
        "content/install.md": { label: "Instalar", description: "Como instalar." },
        "docs/usage.md": { label: "Uso", description: "Como usar." },
        "docs/config.md": { label: "Configuração", description: "Como configurar." },
        "content/faq.md": { label: "Perguntas", description: "Perguntas frequentes." },
      },
    },
  },
  repository: { url: "https://git.example/tiny/docs", branch: "trunk" },
  shareImage: { path: "/card.png", width: 800, height: 400 },
  groups: [
    {
      title: "Start",
      pages: [
        {
          slug: "",
          file: "content/index.md",
          label: "Home",
          description: "What Tinydocs is.",
        },
        {
          slug: "install",
          file: "content/install.md",
          label: "Install",
          description: "How to install.",
        },
      ],
    },
    {
      title: "Guide",
      pages: [
        { slug: "guide/usage", file: "docs/usage.md", label: "Usage", description: "How to use." },
        {
          slug: "guide/config",
          file: "docs/config.md",
          label: "Configuration",
          description: "How to configure.",
        },
      ],
    },
    {
      title: "More",
      pages: [
        {
          slug: "faq",
          file: "content/faq.md",
          label: "FAQ",
          description: "Questions and answers.",
        },
      ],
    },
  ],
});

/** The Markdown of the five pages in both languages, by file. */
export const TINY_SOURCES: Readonly<Record<string, string>> = {
  "content/index.md":
    "# Tinydocs\n\nA tiny site. See [Install](install.md#requirements) and [Usage](../docs/usage.md).\n\n## What it is\n\nSmall.\n",
  "content/pt-BR/index.md":
    "# Tinydocs\n\nUm site pequeno. Veja [Instalar](install.md#requirements) e [Uso](../docs/usage.md).\n\n## O que é\n\nPequeno.\n",
  "content/install.md":
    "# Install\n\n## Requirements\n\nBun.\n\n## Steps\n\n```sh\nbun add tiny\n```\n\nThen read [Configuration](../docs/config.md#options) or the [source](../src/index.ts).\n",
  "content/pt-BR/install.md":
    "# Instalar\n\n## Requisitos\n\nBun.\n\n## Passos\n\n```sh\nbun add tiny\n```\n\nDepois leia [Configuração](../docs/config.md#options) ou o [código](../src/index.ts).\n",
  "docs/usage.md":
    "# Usage\n\nRun it. Needs a `[x](y.md)` mark and [config](config.md).\n\n## Commands\n\n- `tiny build`\n- `tiny serve`\n\n## Options\n\nSee [options](config.md#options).\n",
  "content/pt-BR/docs/usage.md":
    "# Uso\n\nExecute. Precisa de uma marca `[x](y.md)` e de [config](config.md).\n\n## Comandos\n\n- `tiny build`\n- `tiny serve`\n\n## Opções\n\nVeja [opções](config.md#options).\n",
  "docs/config.md":
    "# Configuration\n\nA file named `tiny.json`.\n\n## Options\n\n| name | meaning |\n| ---- | ------- |\n| `a`  | the a   |\n",
  "content/pt-BR/docs/config.md":
    "# Configuração\n\nUm arquivo chamado `tiny.json`.\n\n## Opções\n\n| nome | significado |\n| ---- | ----------- |\n| `a`  | o a         |\n",
  "content/faq.md": "# FAQ\n\n## Is it free?\n\nYes.\n\n## Is it big?\n\nNo.\n",
  "content/pt-BR/faq.md": "# Perguntas\n\n## É grátis?\n\nSim.\n\n## É grande?\n\nNão.\n",
};

export const tinyNav = createSiteNav(tinySite);

export const tinyContent = createDocsContent(tinyNav, {
  sources: TINY_SOURCES,
  updated: (file) => (file === "content/faq.md" ? "2026-01-02T03:04:05+00:00" : undefined),
});

export const tinyHead = createHead(tinySite);

export const tinySeo = createSeo(tinyNav, {
  summary: "Tinydocs is a tiny documentation site.",
  full: { title: "Everything in one text", note: "all the pages in full." },
  extraPages: ["/changelog"],
  extraSections: [
    {
      title: "Changes",
      entries: [{ title: "Changelog", path: "/changelog", note: "What changed." }],
    },
  ],
});
