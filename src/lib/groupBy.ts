/** Preserve insertion order within each group, including ties in sorted inputs. */
export const groupBy = <T, K>(rows: Iterable<T>, key: (row: T) => K): ReadonlyMap<K, T[]> => {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group === undefined) groups.set(id, [row]);
    else group.push(row);
  }
  return groups;
};
