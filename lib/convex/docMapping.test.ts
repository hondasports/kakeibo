import { describe, expect, it } from "vitest";
import { docToFieldsWithId } from "./docMapping";

describe("docToFieldsWithId", () => {
  it("Convexのsystem fieldを除き、_idをdomainのidへ移す", () => {
    const result = docToFieldsWithId({
      _id: "entry-1",
      _creationTime: 123,
      groupId: "group-1",
      amount: 1200,
    });

    expect(result).toEqual({
      id: "entry-1",
      groupId: "group-1",
      amount: 1200,
    });
  });
});
