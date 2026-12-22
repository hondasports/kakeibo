import type { NewUserFields, UserPatch, UserRecord, UserStore } from "../../domain/users/store";

export function makeUser(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: "id1",
    creationTime: 0,
    userId: "u1",
    displayName: "名前",
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

export function makeStore(userByUserId: UserRecord | null, userByEmail: UserRecord | null = null) {
  const calls: { inserts: NewUserFields[]; patches: { id: string; patch: UserPatch }[] } = {
    inserts: [],
    patches: [],
  };
  const store: UserStore = {
    findByUserId: async () => userByUserId,
    findByEmail: async () => userByEmail,
    insert: async (fields) => {
      calls.inserts.push(fields);
      return "newId";
    },
    patch: async (id, patch) => {
      calls.patches.push({ id, patch });
    },
  };
  return { store, calls };
}
