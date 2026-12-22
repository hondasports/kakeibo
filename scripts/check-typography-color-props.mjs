import { parse } from "@babel/parser";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EXTENSIONS = new Set([".tsx"]);

function collectSourceFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(entryPath));
    } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      files.push(entryPath);
    }
  }
  return files;
}

function isTextSecondaryStringLiteral(node) {
  return node?.type === "StringLiteral" && node.value === "text.secondary";
}

function isForbiddenColorAttribute(attribute) {
  if (
    attribute?.type !== "JSXAttribute" ||
    attribute.name?.type !== "JSXIdentifier" ||
    attribute.name.name !== "color"
  ) {
    return false;
  }
  if (isTextSecondaryStringLiteral(attribute.value)) return true;
  return (
    attribute.value?.type === "JSXExpressionContainer" &&
    isTextSecondaryStringLiteral(attribute.value.expression)
  );
}

function visitAst(node, locations) {
  if (!node || typeof node.type !== "string") return;
  if (
    node.type === "JSXOpeningElement" &&
    node.name?.type === "JSXIdentifier" &&
    node.name.name === "Typography"
  ) {
    for (const attribute of node.attributes) {
      if (!isForbiddenColorAttribute(attribute)) continue;
      locations.push({
        column: attribute.loc.start.column + 1,
        line: attribute.loc.start.line,
      });
    }
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value) visitAst(child, locations);
    } else if (value && typeof value === "object") {
      visitAst(value, locations);
    }
  }
}

export function findTypographyTextSecondaryColorProps(source) {
  const ast = parse(source, {
    plugins: ["typescript", "jsx"],
    sourceType: "module",
  });
  const locations = [];
  visitAst(ast, locations);
  return locations;
}

export function collectTypographyTextSecondaryColorPropViolations(rootDirectory) {
  const srcDirectory = path.join(rootDirectory, "src");
  return collectSourceFiles(srcDirectory).flatMap((filePath) => {
    const source = readFileSync(filePath, "utf8");
    return findTypographyTextSecondaryColorProps(source).map((location) => ({
      ...location,
      filePath: path.relative(rootDirectory, filePath),
    }));
  });
}

export function formatTypographyTextSecondaryColorPropViolations(violations) {
  if (violations.length === 0) {
    return "Typography color props check: PASS";
  }
  const lines = violations.map(
    ({ filePath, line, column }) =>
      `${filePath}:${line}:${column} Typography の color="text.secondary" は MUI v9 で適用されないため、sx={{ color: "text.secondary" }} を使ってください`,
  );
  return [`Typography color props check: FAIL (${violations.length}件)`, ...lines].join("\n");
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === path.resolve(fileURLToPath(import.meta.url))) {
  const violations = collectTypographyTextSecondaryColorPropViolations(process.cwd());
  console.log(formatTypographyTextSecondaryColorPropViolations(violations));
  process.exitCode = violations.length === 0 ? 0 : 1;
}
