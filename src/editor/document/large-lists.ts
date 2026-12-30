/** `list.push(...items)` fails with a hundred thousand items, because each is an argument. */
export const addAll = <T>(list: T[], items: Iterable<T>): void => { for (const item of items) list.push(item); };
export const largest = (numbers: Iterable<number>): number => {
  let most = 0;
  for (const number of numbers) most = Math.max(most, number);
  return most;
};
