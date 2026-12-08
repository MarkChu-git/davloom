import {
  siC,
  siCaddy,
  siCplusplus,
  siCss,
  siDocker,
  siGit,
  siGnubash,
  siGo,
  siGraphql,
  siHtml5,
  siJavascript,
  siJson,
  siKotlin,
  siLua,
  siMarkdown,
  siNginx,
  siPhp,
  siPython,
  siReact,
  siRuby,
  siRust,
  siSass,
  siSqlite,
  siSwift,
  siToml,
  siTypescript,
  siYaml,
  type SimpleIcon,
} from "simple-icons";

/** What a fence names: the logo of the language, when it has one, and the name to show. */
export interface Language {
  name: string;
  icon?: SimpleIcon;
}

const LANGUAGES: Record<string, Language> = {
  bash: { name: "Bash", icon: siGnubash },
  caddyfile: { name: "Caddyfile", icon: siCaddy },
  c: { name: "C", icon: siC },
  cpp: { name: "C++", icon: siCplusplus },
  css: { name: "CSS", icon: siCss },
  diff: { name: "Diff", icon: siGit },
  dockerfile: { name: "Dockerfile", icon: siDocker },
  go: { name: "Go", icon: siGo },
  graphql: { name: "GraphQL", icon: siGraphql },
  html: { name: "HTML", icon: siHtml5 },
  javascript: { name: "JavaScript", icon: siJavascript },
  json: { name: "JSON", icon: siJson },
  jsx: { name: "JSX", icon: siReact },
  kotlin: { name: "Kotlin", icon: siKotlin },
  lua: { name: "Lua", icon: siLua },
  markdown: { name: "Markdown", icon: siMarkdown },
  nginx: { name: "nginx", icon: siNginx },
  php: { name: "PHP", icon: siPhp },
  python: { name: "Python", icon: siPython },
  ruby: { name: "Ruby", icon: siRuby },
  rust: { name: "Rust", icon: siRust },
  scss: { name: "SCSS", icon: siSass },
  sql: { name: "SQL", icon: siSqlite },
  swift: { name: "Swift", icon: siSwift },
  toml: { name: "TOML", icon: siToml },
  tsx: { name: "TSX", icon: siReact },
  typescript: { name: "TypeScript", icon: siTypescript },
  yaml: { name: "YAML", icon: siYaml },
};

/** The other words a fence may use for the same language. */
const ALIASES: Record<string, string> = {
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  shellscript: "bash",
  ts: "typescript",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  md: "markdown",
  yml: "yaml",
  py: "python",
  rs: "rust",
  rb: "ruby",
  "c++": "cpp",
  cc: "cpp",
  htm: "html",
  patch: "diff",
  docker: "dockerfile",
  jsonc: "json",
  json5: "json",
  caddy: "caddyfile",
};

/** The language a fence names, or a bare name for one the page has no logo for. */
export const languageOf = (word: string | undefined): Language | undefined => {
  const key = (word ?? "").toLowerCase();
  if (key === "" || key === "text" || key === "txt" || key === "plaintext") return undefined;
  return LANGUAGES[ALIASES[key] ?? key] ?? { name: word ?? key };
};

/** The relative luminance of a color written `RRGGBB`, from 0 (black) to 1 (white), as WCAG defines it. */
export const luminance = (hex: string): number => {
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.039_28 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/**
 * The color to draw a logo in: its own, drawn toward the page's text color so that a pale one holds
 * on a light page and a deep one on a dark page; a near-black one is the text color itself.
 */
export const logoColor = (hex: string): string =>
  luminance(hex) < 0.05
    ? "var(--color-text-primary)"
    : `color-mix(in srgb, #${hex} 78%, var(--color-text-primary))`;
