import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FORBIDDEN_ATTRIBUTE_PATTERN =
  /^color\s*=\s*(?:"text\.secondary"|'text\.secondary'|\{\s*"text\.secondary"\s*\}|\{\s*'text\.secondary'\s*\})/;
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

function isTypographyOpeningStart(source, index) {
  if (!source.startsWith("<Typography", index)) return false;
  const nextCharacter = source[index + "<Typography".length];
  return nextCharacter !== undefined && /[\s/>]/.test(nextCharacter);
}

function locationAt(source, index) {
  const beforeMatch = source.slice(0, index);
  const line = beforeMatch.split("\n").length;
  const column = index - beforeMatch.lastIndexOf("\n");
  return { column, line };
}

function scanTypographyOpeningTag(source, startIndex) {
  const forbiddenIndexes = [];
  let braceDepth = 0;
  let quote = null;

  for (let index = startIndex + 1; index < source.length; index += 1) {
    const character = source[index];
    if (quote !== null) {
      if (character === "\\") {
        index += 1;
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === '"' || character === "'" || character === "`") {
      quote = character;
      continue;
    }
    if (character === "{") {
      braceDepth += 1;
      continue;
    }
    if (character === "}" && braceDepth > 0) {
      braceDepth -= 1;
      continue;
    }
    if (braceDepth === 0 && character === ">") {
      return { endIndex: index, forbiddenIndexes };
    }
    if (braceDepth === 0 && /\s/.test(source[index - 1] ?? "")) {
      const forbiddenMatch = source.slice(index).match(FORBIDDEN_ATTRIBUTE_PATTERN);
      if (forbiddenMatch) {
        forbiddenIndexes.push(index);
        index += forbiddenMatch[0].length - 1;
      }
    }
  }
  return { endIndex: source.length - 1, forbiddenIndexes };
}

export function findTypographyTextSecondaryColorProps(source) {
  const locations = [];
  for (let index = 0; index < source.length; index += 1) {
    if (!isTypographyOpeningStart(source, index)) continue;
    const scan = scanTypographyOpeningTag(source, index);
    locations.push(
      ...scan.forbiddenIndexes.map((forbiddenIndex) => locationAt(source, forbiddenIndex)),
    );
  }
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
