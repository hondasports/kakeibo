import { describe, expect, it, vi } from "vitest";
import { createEntryFavoriteReadRepository } from "./convexEntryFavoriteRepository";

function favoriteDoc(id: string, createdAt: number) {
  return {
    _id: id,
    _creationTime: createdAt,
    userId: "user-1",
    groupId: "group-1",
    title: id,
    categoryId: "cat-1",
    amountYen: 100,
    createdAt,
    updatedAt: createdAt,
  };
}

describe("convexEntryFavoriteRepository.listByUserAndGroup", () => {
  it("createdAtの新しい順で返す", async () => {
    const collectMock = vi
      .fn()
      .mockResolvedValue([
        favoriteDoc("middle", 200),
        favoriteDoc("old", 100),
        favoriteDoc("new", 300),
      ]);
    const queryMock = vi.fn().mockReturnValue({
      withIndex: vi.fn().mockReturnValue({ collect: collectMock }),
    });
    const repo = createEntryFavoriteReadRepository({
      db: { query: queryMock },
    } as never);

    const favorites = await repo.listByUserAndGroup("user-1", "group-1");

    expect(favorites.map((favorite) => favorite.id)).toEqual(["new", "middle", "old"]);
  });
});
