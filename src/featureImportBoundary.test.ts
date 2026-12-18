import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parseSync } from "vite";
import { describe, expect, it } from "vitest";

const sourceRoot = resolve(process.cwd(), "src");
const featuresRoot = join(sourceRoot, "features");
const BARREL_LESS_SHARED_FEATURES = new Set(["summary-shared", "receipt-review"]);
const ROUTER_FILE = join(sourceRoot, "router.tsx");

const isProductionSource = (file: string) =>
  /\.tsx?$/.test(file) &&
  !file.endsWith(".d.ts") &&
  !/\.test\.tsx?$/.test(file) &&
  !/TestMocks\.tsx?$/.test(file) &&
  !/testFixtures\.tsx?$/.test(file) &&
  !file.split(sep).includes("test");

const productionFiles = (readdirSync(sourceRoot, { recursive: true, encoding: "utf8" }) as string[])
  .filter(isProductionSource)
  .map((file) => join(sourceRoot, file));

type ModuleReference = { specifier: string | null; source: string; dynamic: boolean };

function moduleReferences(file: string, code = readFileSync(file, "utf8")): ModuleReference[] {
  const { module } = parseSync(file, code);
  const references: ModuleReference[] = [];
  for (const item of module.staticImports) {
    references.push({
      specifier: item.moduleRequest.value,
      source: item.moduleRequest.value,
      dynamic: false,
    });
  }
  for (const item of module.staticExports) {
    for (const entry of item.entries) {
      if (entry.moduleRequest) {
        references.push({
          specifier: entry.moduleRequest.value,
          source: entry.moduleRequest.value,
          dynamic: false,
        });
      }
    }
  }
  for (const item of module.dynamicImports) {
    const source = code.slice(item.moduleRequest.start, item.moduleRequest.end);
    let expression = source.trim();
    for (
      let inner = /^\(([\s\S]*)\)$/.exec(expression);
      inner;
      inner = /^\(([\s\S]*)\)$/.exec(expression)
    ) {
      expression = inner[1].trim();
    }
    const literal = /^(["'`])([^"'`$]*)\1$/.exec(expression);
    references.push({ specifier: literal ? literal[2] : null, source, dynamic: true });
  }
  return references;
}

function featureOf(file: string): string | null {
  const fromFeatures = relative(featuresRoot, file);
  if (fromFeatures.startsWith("..")) return null;
  return fromFeatures.split(sep)[0] ?? null;
}

const stripExtension = (file: string) => file.replace(/\.tsx?$/, "");

const projectRoot = dirname(sourceRoot);

function resolveSpecifier(importer: string, specifier: string): string | null {
  if (specifier.startsWith(".")) return stripExtension(resolve(dirname(importer), specifier));
  if (specifier.startsWith("/")) return stripExtension(join(projectRoot, specifier));
  return null;
}

function reexportedSpecifiers(file: string, code = readFileSync(file, "utf8")): Set<string> {
  const { module } = parseSync(file, code);
  const specifiers = new Set<string>();
  const exportedLocalNames = new Set<string>();
  for (const item of module.staticExports) {
    for (const entry of item.entries) {
      if (entry.moduleRequest) specifiers.add(entry.moduleRequest.value);
      else if (entry.localName.name) exportedLocalNames.add(entry.localName.name);
    }
  }
  for (const item of module.staticImports) {
    if (item.entries.some((entry) => exportedLocalNames.has(entry.localName.value))) {
      specifiers.add(item.moduleRequest.value);
    }
  }
  return specifiers;
}

function barrelExportedFiles(feature: string): Set<string> {
  const barrel = join(featuresRoot, feature, "index.ts");
  if (!existsSync(barrel)) return new Set();
  return new Set(
    [...reexportedSpecifiers(barrel)]
      .map((specifier) => resolveSpecifier(barrel, specifier))
      .filter((target): target is string => target !== null),
  );
}

function violationsOf(file: string, references: ModuleReference[]): string[] {
  const violations: string[] = [];
  const importer = featureOf(file);
  for (const { specifier, source, dynamic } of references) {
    const at = `${relative(sourceRoot, file)} -> ${source}`;
    if (specifier === null) {
      violations.push(`静的に解決できない動的 import: ${at}`);
      continue;
    }
    const target = resolveSpecifier(file, specifier);
    if (target === null) continue;
    const targetFeature = featureOf(target);
    if (targetFeature === null) continue;
    const insideTarget = relative(join(featuresRoot, targetFeature), target);
    const isBarrel = insideTarget === "" || insideTarget === "index";

    if (importer === targetFeature) {
      if (isBarrel) violations.push(`同一 feature 内で自分の barrel を import: ${at}`);
      continue;
    }
    if (isBarrel || BARREL_LESS_SHARED_FEATURES.has(targetFeature)) continue;
    if (file === ROUTER_FILE && insideTarget.split(sep)[0] === "pages") {
      if (dynamic || !barrelExportedFiles(targetFeature).has(target)) continue;
      violations.push(`barrel で公開済みの page を router が静的に直接 import: ${at}`);
      continue;
    }
    violations.push(`barrel を迂回した import: ${at}`);
  }
  return violations;
}

const findViolations = () =>
  productionFiles.flatMap((file) => violationsOf(file, moduleReferences(file)));

type FeatureImportEdge = {
  importerFeature: string;
  targetFeature: string;
  at: string;
};

function featureImportEdges(file: string, references: ModuleReference[]): FeatureImportEdge[] {
  const importerFeature = featureOf(file);
  if (importerFeature === null) return [];

  const edges: FeatureImportEdge[] = [];
  const seenTargetFeatures = new Set<string>();
  for (const { specifier, source } of references) {
    if (specifier === null) continue;
    const target = resolveSpecifier(file, specifier);
    if (target === null) continue;
    const targetFeature = featureOf(target);
    if (targetFeature === null || targetFeature === importerFeature) continue;
    if (seenTargetFeatures.has(targetFeature)) continue;

    seenTargetFeatures.add(targetFeature);
    edges.push({
      importerFeature,
      targetFeature,
      at: `${relative(sourceRoot, file)} -> ${source}`,
    });
  }
  return edges;
}

function stronglyConnectedComponents(
  nodes: readonly string[],
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
): string[][] {
  let nextIndex = 0;
  const indexByNode = new Map<string, number>();
  const lowLinkByNode = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];

  function connect(node: string) {
    indexByNode.set(node, nextIndex);
    lowLinkByNode.set(node, nextIndex);
    nextIndex += 1;
    stack.push(node);
    onStack.add(node);

    for (const target of adjacency.get(node) ?? []) {
      if (!indexByNode.has(target)) {
        connect(target);
        lowLinkByNode.set(node, Math.min(lowLinkByNode.get(node)!, lowLinkByNode.get(target)!));
      } else if (onStack.has(target)) {
        lowLinkByNode.set(node, Math.min(lowLinkByNode.get(node)!, indexByNode.get(target)!));
      }
    }

    if (lowLinkByNode.get(node) === indexByNode.get(node)) {
      const component: string[] = [];
      for (;;) {
        const member = stack.pop();
        if (member === undefined) break;
        onStack.delete(member);
        component.push(member);
        if (member === node) break;
      }
      components.push(component);
    }
  }

  for (const node of nodes) {
    if (!indexByNode.has(node)) connect(node);
  }
  return components;
}

function featureImportCycleViolations(edges: readonly FeatureImportEdge[]): string[] {
  const firstEdgeByPair = new Map<string, FeatureImportEdge>();
  const adjacency = new Map<string, Set<string>>();
  const ensureNode = (feature: string) => {
    if (!adjacency.has(feature)) adjacency.set(feature, new Set());
  };

  for (const edge of edges) {
    ensureNode(edge.importerFeature);
    ensureNode(edge.targetFeature);
    adjacency.get(edge.importerFeature)?.add(edge.targetFeature);

    const pairKey = `${edge.importerFeature} -> ${edge.targetFeature}`;
    if (!firstEdgeByPair.has(pairKey)) firstEdgeByPair.set(pairKey, edge);
  }

  const violations: string[] = [];
  const components = stronglyConnectedComponents([...adjacency.keys()], adjacency);
  for (const component of components) {
    const members = new Set(component);
    const hasSelfLoop = component.some((feature) => adjacency.get(feature)?.has(feature));
    if (component.length === 1 && !hasSelfLoop) continue;

    const descriptions = [...firstEdgeByPair.values()]
      .filter((edge) => members.has(edge.importerFeature) && members.has(edge.targetFeature))
      .map((edge) => `${edge.importerFeature} -> ${edge.targetFeature} (${edge.at})`)
      .sort();
    violations.push(`feature 間の import が循環: ${descriptions.join("; ")}`);
  }
  return violations.sort();
}

const findFeatureImportCycleViolations = () =>
  featureImportCycleViolations(
    productionFiles.flatMap((file) => featureImportEdges(file, moduleReferences(file))),
  );

describe("feature 間の import 方針（docs/technical-design.md §5.1）", () => {
  it("barrel を持たない共有 feature は summary-shared と receipt-review で、どちらも index.ts を持たない", () => {
    for (const feature of BARREL_LESS_SHARED_FEATURES) {
      expect(existsSync(join(featuresRoot, feature))).toBe(true);
      expect(existsSync(join(featuresRoot, feature, "index.ts"))).toBe(false);
    }
  });

  it("import の参照先を構文から取り出す（コメントは無視し、括弧・テンプレートリテラルで囲んだ文字列は値を取り、式の動的 import は解決不能とする）", () => {
    const code = [
      '// import { commented } from "../../auth/hooks/signOutState";',
      'import { a } from "../../auth";',
      'export { b } from "./b";',
      'const c = () => import(("../../auth/hooks/signOutState"));',
      "const d = () => import(('react-router-dom'));",
      "const e = () => import(`../../week`);",
      "const f = (name: string) => import(`../../${name}`);",
    ].join("\n");
    expect(
      moduleReferences("sample.tsx", code).map(({ specifier, dynamic }) => ({
        specifier,
        dynamic,
      })),
    ).toEqual([
      { specifier: "../../auth", dynamic: false },
      { specifier: "./b", dynamic: false },
      { specifier: "../../auth/hooks/signOutState", dynamic: true },
      { specifier: "react-router-dom", dynamic: true },
      { specifier: "../../week", dynamic: true },
      { specifier: null, dynamic: true },
    ]);
  });

  it("barrel が公開するファイルは export から数え、副作用 import や export しない import は数えない", () => {
    const barrel = [
      'import "./pages/SideEffectPage";',
      'import { HiddenPage } from "./pages/HiddenPage";',
      'import { LocalPage } from "./pages/LocalPage";',
      "export { LocalPage };",
      'export { ReexportedPage } from "./pages/ReexportedPage";',
      'export * from "./lib/all";',
      "void HiddenPage;",
    ].join("\n");
    expect([...reexportedSpecifiers("index.ts", barrel)].sort()).toEqual([
      "./lib/all",
      "./pages/LocalPage",
      "./pages/ReexportedPage",
    ]);
  });

  it("相対指定子に加えてルート相対の指定子（/src/...）も参照先を解決し、barrel を迂回すれば違反にする", () => {
    const importer = join(featuresRoot, "settings", "pages", "SettingsPage.tsx");
    const from = relative(sourceRoot, importer);
    const reference = (specifier: string): ModuleReference => ({
      specifier,
      source: specifier,
      dynamic: false,
    });
    expect(
      violationsOf(importer, [
        reference("/src/features/auth/hooks/signOutState"),
        reference("../../auth/hooks/signOutState"),
        reference("/src/features/auth"),
        reference("react-router-dom"),
      ]),
    ).toEqual([
      `barrel を迂回した import: ${from} -> /src/features/auth/hooks/signOutState`,
      `barrel を迂回した import: ${from} -> ../../auth/hooks/signOutState`,
    ]);
  });

  it("feature 外・別 feature からは barrel 経由で import し、同一 feature 内では自分の barrel を使わない（共有 feature と、router.tsx が lazy load する page・barrel に無い page は除く）", () => {
    expect(findViolations()).toEqual([]);
  });

  it("3つ以上の feature を回る循環も検出する", () => {
    const edge = (
      importerFeature: string,
      targetFeature: string,
      at: string,
    ): FeatureImportEdge => ({ importerFeature, targetFeature, at });

    expect(
      featureImportCycleViolations([
        edge("alpha", "beta", "alpha.ts -> ../../beta"),
        edge("beta", "gamma", "beta.ts -> ../../gamma"),
        edge("gamma", "alpha", "gamma.ts -> ../../alpha"),
        edge("delta", "alpha", "delta.ts -> ../../alpha"),
      ]),
    ).toEqual([
      "feature 間の import が循環: alpha -> beta (alpha.ts -> ../../beta); beta -> gamma (beta.ts -> ../../gamma); gamma -> alpha (gamma.ts -> ../../alpha)",
    ]);
  });

  it("feature 間の import に循環がない", () => {
    expect(findFeatureImportCycleViolations()).toEqual([]);
  });
});
