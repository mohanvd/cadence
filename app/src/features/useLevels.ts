import * as React from 'react';
import { mediaLevels } from '@/desktop';

/** Skipping through an album should not measure every song passed. */
const SETTLED_MS = 500;

/** Empty until they are known, and where they cannot be. */
const NONE: readonly number[] = [];

const KEPT = 30;
const known = new Map<string, readonly number[]>();

/** How loud a file is from beginning to end, measured the first time it plays. */
export function useLevels(path: string | null): readonly number[] {
  const [, setAsked] = React.useState('');
  React.useEffect(() => {
    if (!path || known.has(path)) return undefined;
    let live = true;
    const timer = window.setTimeout(() => {
      void mediaLevels(path).then((levels) => {
        known.set(path, levels);
        if (known.size > KEPT) known.delete(known.keys().next().value!);
        if (live) setAsked(path);
      });
    }, SETTLED_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [path]);
  return (path && known.get(path)) || NONE;
}
