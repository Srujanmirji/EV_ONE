/**
 * Where a page starts, for a list filtered on something that changes. Prisma
 * finds the cursor row's place even after it has left the filter, so it is
 * excluded by id: `skip: 1` would then drop the next row instead. The sort
 * columns themselves must not change.
 */
export const afterCursor = <Where extends object>(
  where: Where,
  cursor?: string,
): { where: Where; cursor?: { id: string } } =>
  cursor
    ? { where: { ...where, id: { not: cursor } }, cursor: { id: cursor } }
    : { where };
