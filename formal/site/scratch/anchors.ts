import { readFileSync } from "node:fs";
import { DOC_PAGES, contentFile, headingsOf } from "/home/user/davloom/apps/site/src/content/nav";
const root = "/home/user/davloom";
let diff = 0,
  same = 0,
  countMismatch = 0;
for (const p of DOC_PAGES) {
  const en = headingsOf(readFileSync(`${root}/${contentFile(p.file, "en")}`, "utf8"));
  const zh = headingsOf(readFileSync(`${root}/${contentFile(p.file, "zh-CN")}`, "utf8"));
  if (en.length !== zh.length) {
    countMismatch++;
    console.log("COUNT", p.slug, en.length, zh.length);
  }
  en.forEach((h, i) => {
    if (zh[i]?.id === h.id) same++;
    else {
      diff++;
      if (diff < 6) console.log(p.slug, h.id, "->", zh[i]?.id);
    }
  });
}
console.log({ same, diff, countMismatch });
