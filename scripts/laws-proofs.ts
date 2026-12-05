// Writes packages/laws/PROOF.bend: a proof by exhaustive case analysis for every law in LAWS.bend
// whose parameters all range over finite types, the constructors of which are listed below. Each
// leaf is `{==}`, so the checker evaluates both sides of the law for every combination. Laws over
// other types get their proofs by hand, in packages/laws/proofs/<law>.bend, which this script
// appends. The lemmas those proofs share live in packages/laws/proofs/lemmas.bend, which comes
// before every proof: `bun run laws:proofs`.
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const lawsDir = fileURLToPath(new URL("../packages/laws/", import.meta.url));

const FINITE: Record<string, string[]> = {
  Bool: ["False{}", "True{}"],
  "T.Node": ["T.Absent{}", "T.File{}", "T.Folder{}"],
  "P.Access": ["P.ReadOnly{}", "P.ReadWrite{}"],
  "P.Method": [
    "P.MOptions{}",
    "P.MGet{}",
    "P.MHead{}",
    "P.MPropfind{}",
    "P.MPut{}",
    "P.MMkcol{}",
    "P.MDelete{}",
    "P.MProppatch{}",
    "P.MCopy{}",
    "P.MMove{}",
    "P.MLock{}",
    "P.MUnlock{}",
    "P.MOther{}",
  ],
  "C.Check": ["C.Unset{}", "C.Holds{}", "C.Fails{}"],
  "P.Relation": ["P.Inside{}", "P.Above{}", "P.Outside{}"],
  "M.Source": ["M.SFile{}", "M.SFolder{}"],
  "M.Target": ["M.TAbsent{}", "M.TSame{}", "M.TDiffers{}", "M.TFolder{}"],
  "K.Scope": ["K.Exclusive{}", "K.Shared{}"],
  "K.Depth": ["K.Shallow{}", "K.Deep{}"],
  "K.Place": ["K.Same{}", "K.Above{}", "K.Below{}", "K.Apart{}"],
  "S.Failure": [
    "S.FNotFound{}",
    "S.FNoParent{}",
    "S.FExists{}",
    "S.FIsCollection{}",
    "S.FNotCollection{}",
    "S.FIntoItself{}",
    "S.FRoot{}",
    "S.FInsufficientStorage{}",
    "S.FTooLarge{}",
    "S.FSizeMismatch{}",
    "S.FUnavailable{}",
    "S.FNameRefused{}",
    "S.FNameRefusedReplaced{}",
    "S.FHiddenObjects{}",
    "S.FCrossBackend{}",
    "S.FTooMany{}",
    "S.FPreconditionFailed{}",
  ],
  "F.Query": ["F.QAllProp{}", "F.QPropName{}", "F.QPropDav{}", "F.QPropOther{}"],
  "O.Code": [
    "O.CNotStore{}",
    "O.CNoSuchKey{}",
    "O.CTooLarge{}",
    "O.CRefusedKey{}",
    "O.CNoCode{}",
    "O.CUnwritable{}",
    "O.CPrecondition{}",
    "O.CFull{}",
    "O.COther{}",
  ],
  "O.Status": ["O.S400{}", "O.S412{}", "O.S507{}", "O.SOther{}"],
  "O.Listing": ["O.LShowsKey{}", "O.LNotKey{}", "O.LRefused{}", "O.LFailed{}"],
  "W.Where": ["W.WRoot{}", "W.WUnknownTop{}", "W.WUnknownDeep{}", "W.WMountRoot{}", "W.WInside{}"],
  "W.Op": [
    "W.OpStat{}",
    "W.OpList{}",
    "W.OpRead{}",
    "W.OpWrite{}",
    "W.OpMkcol{}",
    "W.OpRemove{}",
    "W.OpPatch{}",
    "W.OpQuota{}",
  ],
  "H.StatusKind": ["H.KInformational{}", "H.KNoContent{}", "H.KNotModified{}", "H.KOther{}"],
  "H.Form": ["H.FOrigin{}", "H.FAbsolute{}", "H.FAsterisk{}", "H.FInvalid{}"],
  "H.RootMethod": ["H.RRead{}", "H.RDav{}", "H.ROther{}"],
  "K.IfState": ["K.NoHeader{}", "K.Malformed{}", "K.NoneTrue{}", "K.SomeTrue{}"],
  "I.Count": ["I.CNone{}", "I.COne{}", "I.CMany{}"],
  "X.Hop": ["X.HTrusted{}", "X.HUntrusted{}", "X.HInvalid{}"],
  "Q.Depth": ["Q.DAbsent{}", "Q.DZero{}", "Q.DOne{}", "Q.DInfinity{}", "Q.DMalformed{}"],
  "U.Effect": [
    "U.EffRead{}",
    "U.EffChange{}",
    "U.EffEndSelf{}",
    "U.EffDestroy{}",
    "U.EffCredential{}",
    "U.EffDisclose{}",
  ],
};

const laws = await Bun.file(join(lawsDir, "LAWS.bend")).text();
const imports = laws.split("\n").filter((line) => line.startsWith("import ./src/"));
const out = ["import Base", "import ./LAWS.bend as L", ...imports, ""];
const manual = new Set<string>();
try {
  for (const file of await readdir(join(lawsDir, "proofs")))
    if (file.endsWith(".bend")) manual.add(file.slice(0, -5));
} catch {
  // No hand-written proofs yet.
}
if (manual.delete("lemmas")) {
  out.push((await Bun.file(join(lawsDir, "proofs", "lemmas.bend")).text()).trimEnd(), "");
}

const caseTree = (params: [string, string][], depth: number): string[] => {
  const pad = "  ".repeat(depth);
  const [first, ...rest] = params;
  if (!first) return [`${pad}{==}`];
  const constructors = FINITE[first[1]];
  if (!constructors) throw new Error(`no constructors listed for ${first[1]}`);
  return [
    `${pad}match ${first[0]}:`,
    ...constructors.flatMap((c) => [`${pad}  case ${c}:`, ...caseTree(rest, depth + 2)]),
  ];
};

const lawPattern = /^law (\w+):\n((?:  for .*\n)*)/gm;
for (const match of laws.matchAll(lawPattern)) {
  const name = match[1] ?? "";
  if (manual.has(name)) {
    out.push((await Bun.file(join(lawsDir, "proofs", `${name}.bend`)).text()).trimEnd(), "");
    continue;
  }
  const params = [...(match[2] ?? "").matchAll(/  for (\w+): (\S+)/g)].map(
    (m): [string, string] => [m[1] ?? "", m[2] ?? ""],
  );
  out.push(`def L.${name}(${params.map(([p]) => p).join(", ")}):`, ...caseTree(params, 1), "");
}
await Bun.write(join(lawsDir, "PROOF.bend"), out.join("\n"));
console.log("wrote packages/laws/PROOF.bend");
