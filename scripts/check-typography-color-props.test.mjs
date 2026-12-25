import { describe, expect, it } from "vitest";
import {
  findTypographyTextSecondaryColorProps,
  formatTypographyTextSecondaryColorPropViolations,
} from "./check-typography-color-props.mjs";

describe("findTypographyTextSecondaryColorProps", () => {
  it('Typography の直接指定 color="text.secondary" を位置付きで検出する', () => {
    const source = `import { Typography } from "@mui/material";

export function Example() {
  return (
    <Typography
      color="text.secondary"
      variant="body2"
    >
      補助文言
    </Typography>
  );
}
`;

    expect(findTypographyTextSecondaryColorProps(source)).toEqual([{ column: 7, line: 6 }]);
  });

  it("sx と textSecondary への置き換え後は検出しない", () => {
    const source = `<><Typography sx={{ color: "text.secondary" }} variant="body2">補助文言</Typography>
<Typography color="textSecondary" variant="body2">補助文言</Typography></>`;

    expect(findTypographyTextSecondaryColorProps(source)).toEqual([]);
  });

  it("sx式の中の > より後にある直接指定も検出する", () => {
    const source = `<Typography sx={{ width: count > 1 ? 1 : 2 }} color="text.secondary">補助文言</Typography>`;

    expect(findTypographyTextSecondaryColorProps(source)).toEqual([{ column: 47, line: 1 }]);
  });

  it("Typography以外の同じ属性は対象にしない", () => {
    const source = `<Box color="text.secondary">補助文言</Box>`;

    expect(findTypographyTextSecondaryColorProps(source)).toEqual([]);
  });

  it("single quote・JSX式・空白を含む同値の直接指定も検出する", () => {
    const cases = [
      `<Typography color='text.secondary'>補助文言</Typography>`,
      `<Typography color={"text.secondary"}>補助文言</Typography>`,
      `<Typography color = { 'text.secondary' }>補助文言</Typography>`,
    ];

    for (const source of cases) {
      expect(findTypographyTextSecondaryColorProps(source)).toHaveLength(1);
    }
  });
});

describe("formatTypographyTextSecondaryColorPropViolations", () => {
  it("違反がなければPASS、あればファイル位置と修正方法を出す", () => {
    expect(formatTypographyTextSecondaryColorPropViolations([])).toBe(
      "Typography color props check: PASS",
    );

    const output = formatTypographyTextSecondaryColorPropViolations([
      { column: 7, filePath: "src/features/example.tsx", line: 6 },
    ]);
    expect(output).toContain("FAIL (1件)");
    expect(output).toContain("src/features/example.tsx:6:7");
    expect(output).toContain('sx={{ color: "text.secondary" }}');
  });
});
