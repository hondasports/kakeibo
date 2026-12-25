/** Convex Doc の `_id` をdomain層の `id` へ写し替え、system fieldを除く。 */
export function docToFieldsWithId<Doc extends { _id: string; _creationTime: number }>(
  doc: Doc,
): Omit<Doc, "_id" | "_creationTime"> & { id: Doc["_id"] } {
  const { _id, _creationTime, ...fields } = doc;
  return { ...fields, id: _id };
}
