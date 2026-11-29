import { useEffect, useMemo, type DependencyList } from "react";

interface Disposable {
  dispose(): void;
}

const disposeOne = (v: Disposable) => v.dispose();

/** Disposes every item; for hooks that build a list of textures or materials. */
export const disposeEach = <T extends Disposable>(list: T[]) => list.forEach(disposeOne);

/**
 * `useMemo` for GPU resources: the previous value is disposed when `deps` change and on unmount,
 * so theme switches and remounts don't leak textures or materials.
 */
export function useDisposable<T>(factory: () => T, deps: DependencyList, dispose: (value: NoInfer<T>) => void = disposeOne as (value: T) => void): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(factory, deps);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => dispose(value), [value]);
  return value;
}
