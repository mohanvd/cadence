import * as React from 'react';
import { useArtworkUrl, useStillUrl } from '@/desktop';
import { Icon, type IconName } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

/**
 * A picture from the shell, or a quiet mark where there is none.
 *
 * Whether a file has a sleeve is only known by asking for it, so the mark is
 * underneath from the start and the picture arrives over it.
 */
function Picture({
  url,
  mark,
  className,
}: {
  url: string | null;
  mark: IconName;
  className?: string | undefined;
}) {
  const [shown, setShown] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState<string | null>(null);

  return (
    <span
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden bg-surface-2 text-fg-subtle',
        className,
      )}
    >
      {shown !== url && <Icon name={mark} size="36%" className="max-h-14 max-w-14 opacity-50" />}
      {url && failed !== url && (
        <img
          // A new picture is a new element, so the last one never shows under this name.
          key={url}
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setShown(url)}
          onError={() => setFailed(url)}
          className={cn(
            'absolute inset-0 size-full object-cover transition-opacity duration-200',
            shown === url ? 'opacity-100' : 'opacity-0',
          )}
        />
      )}
    </span>
  );
}

/** A record's sleeve. `width` is in real pixels, so ask for twice what is drawn. */
export function Artwork({
  path,
  version,
  width,
  className,
}: {
  path: string | null;
  /** When the file last changed: a new sleeve is a new address. */
  version?: number | undefined;
  width: number;
  className?: string;
}) {
  return <Picture url={useArtworkUrl(path, width, version)} mark="music" className={className} />;
}

/** A frame of a film. */
export function Still({
  path,
  version,
  at,
  width = 480,
  className,
}: {
  path: string | null;
  version?: number | undefined;
  at: number;
  /** In real pixels, like a sleeve's. */
  width?: number;
  className?: string;
}) {
  return (
    <Picture url={useStillUrl(path, { at, width, version })} mark="film" className={className} />
  );
}
