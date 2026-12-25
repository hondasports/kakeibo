import { screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectEmotionDeclarations, expectFocusVisibleOutline } from "../../../test/cssText";
import { renderWithProviders } from "../../../test/render";
import { ActiveGroupLink } from "./ActiveGroupLink";

const useQueryMock = vi.hoisted(() => vi.fn());

vi.mock("convex/react", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
}));

const activeGroup = {
  _id: "group-active",
  clerkOrganizationId: "org-active",
  createdAt: 1,
  isActive: true,
  name: "山田家",
  role: "owner",
};
const inactiveGroup = {
  _id: "group-inactive",
  clerkOrganizationId: "org-inactive",
  createdAt: 2,
  isActive: false,
  name: "佐藤家",
  role: "member",
};

function mockGroups(groups: unknown) {
  useQueryMock.mockImplementation((reference: unknown) => {
    if (
      getFunctionName(reference as Parameters<typeof getFunctionName>[0]) ===
      "groups/queries:listMyGroups"
    ) {
      return groups;
    }
    return undefined;
  });
}

function renderLink() {
  return renderWithProviders(
    <MemoryRouter>
      <ActiveGroupLink />
    </MemoryRouter>,
  );
}

describe("ActiveGroupLink", () => {
  beforeEach(() => {
    useQueryMock.mockReset();
  });

  it("複数グループではactiveな家計簿名だけを /group/select への静かなリンクで表示する", () => {
    mockGroups([activeGroup, inactiveGroup]);

    renderLink();

    const link = screen.getByRole("link", { name: "家計簿：山田家を切り替える" });
    expect(link).toHaveTextContent("家計簿：山田家");
    expect(link).toHaveAttribute("href", "/group/select");
    expect(screen.queryByText(/佐藤家/)).not.toBeInTheDocument();
    expectFocusVisibleOutline(link);

    const declarations = collectEmotionDeclarations(link);
    expect(declarations).toContain("min-height:44px");
    expect(declarations).toContain("max-width:240px");
    expect(declarations).toContain("white-space:nowrap");
    expect(declarations).toContain("text-overflow:ellipsis");
  });

  it("1グループだけなら何も表示しない", () => {
    mockGroups([activeGroup]);

    const { container } = renderLink();

    expect(container).toBeEmptyDOMElement();
  });

  it("グループ一覧の読み込み中は何も表示しない", () => {
    mockGroups(undefined);

    const { container } = renderLink();

    expect(container).toBeEmptyDOMElement();
  });

  it("複数グループでもactiveが解決しないときは何も表示しない", () => {
    mockGroups([{ ...activeGroup, isActive: false }, inactiveGroup]);

    const { container } = renderLink();

    expect(container).toBeEmptyDOMElement();
  });
});
