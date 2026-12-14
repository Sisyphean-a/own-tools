export type SingleResultBehavior = 'goto' | 'peek';

export async function presentDefinitionLocations<T>(
  locations: readonly T[] | undefined,
  behavior: SingleResultBehavior,
  showReferences: (locations: readonly T[]) => PromiseLike<unknown>,
): Promise<T[] | undefined> {
  if (!locations?.length) {
    return undefined;
  }

  if (locations.length === 1 && behavior === 'peek') {
    await showReferences(locations);
    return [];
  }

  return [...locations];
}
