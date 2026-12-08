// The language seam alone: what a host imports to tell the engine its language, without the
// renderer, which the package entry (../index.ts) brings with it.
export { DocsEngineProvider, engineTranslator, useEngineT } from "./context";
export type { EngineTranslator } from "./context";
export {
  ENGINE_CATALOGS,
  ENGINE_MESSAGE_KEYS,
  en as engineEn,
  zhCN as engineZhCN,
} from "./messages";
export type { EngineMessageKey, EngineMessages } from "./messages";
