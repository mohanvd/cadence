import * as React from 'react';
import { filmFacts, type FilmFacts } from '@/desktop';

const NOTHING: FilmFacts = { bits: null, chapters: [] };

/** What a film says about itself. Nothing until it is known, or for a link. */
export function useFilmFacts(path: string | null): FilmFacts {
  const [found, setFound] = React.useState<{ path: string; facts: FilmFacts } | null>(null);
  React.useEffect(() => {
    if (!path) return undefined;
    let live = true;
    void filmFacts(path).then((facts) => live && setFound({ path, facts }));
    return () => {
      live = false;
    };
  }, [path]);
  return found && found.path === path ? found.facts : NOTHING;
}
