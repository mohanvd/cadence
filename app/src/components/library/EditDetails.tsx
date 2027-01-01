import * as React from 'react';
import { Dialog, DialogField } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icons';
import { musicWrite, pickPicture, toPlayableUrl } from '@/desktop';
import { count } from '@/lib/format';
import type { Song } from '@/lib/library';
import { cn } from '@/lib/utils';
import { useLibraryStore } from '@/store/libraryStore';
import { reasonOf } from '@/store/noticeStore';
import { Artwork } from './Artwork';

interface Field {
  tag: string;
  label: string;
  read: (song: Song) => string | number | null;
  /** Belongs to one track, so it is not offered for several. */
  single?: boolean;
  number?: boolean;
}

const FIELDS: Field[] = [
  { tag: 'title', label: 'Title', read: (song) => song.title, single: true },
  { tag: 'artist', label: 'Artist', read: (song) => song.artist },
  { tag: 'album', label: 'Album', read: (song) => song.album },
  { tag: 'album_artist', label: 'Album artist', read: (song) => song.albumArtist },
  { tag: 'track', label: 'Track', read: (song) => song.track, single: true, number: true },
  { tag: 'date', label: 'Year', read: (song) => song.year, number: true },
  { tag: 'genre', label: 'Genre', read: (song) => song.genre },
];

/** The value every track agrees on, or null when they do not. */
function shared(songs: readonly Song[], read: Field['read']): string | null {
  const values = new Set(songs.map((song) => String(read(song) ?? '')));
  return values.size === 1 ? [...values][0]! : null;
}

/**
 * Change what files say about themselves.
 *
 * Only the fields somebody typed in are written, so opening this on thirty
 * tracks to fix the year leaves thirty different artists alone.
 */
export function EditDetails({ songs, onClose }: { songs: readonly Song[]; onClose: () => void }) {
  const first = songs[0]!;
  const several = songs.length > 1;
  const fields = FIELDS.filter((field) => !several || !field.single);
  const [typed, setTyped] = React.useState<Record<string, string>>({});
  const [cover, setCover] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [failed, setFailed] = React.useState('');
  const load = useLibraryStore((state) => state.load);

  const save = async () => {
    setSaving(true);
    setFailed('');
    const tags = Object.fromEntries(
      Object.entries(typed).map(([tag, value]) => [tag, value.trim()]),
    );
    try {
      await musicWrite(songs.map((song) => song.path), tags, cover);
      await load();
      onClose();
    } catch (err) {
      setFailed(reasonOf(err));
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={several ? `Edit ${count(songs.length, 'track')}` : 'Edit details'}
      description="Saved in the files themselves, so other players see it too."
      confirm={saving ? 'Saving' : 'Save'}
      ready={!saving && (cover !== null || Object.keys(typed).length > 0)}
      onConfirm={() => void save()}
      onCancel={() => {
        if (!saving) onClose();
      }}
      className="w-[36rem]"
    >
      <div className="flex gap-6">
        <button
          type="button"
          onClick={() => void pickPicture().then((picked) => picked && setCover(picked))}
          aria-label="Choose a sleeve"
          className="group relative size-32 shrink-0 overflow-hidden rounded-[8px]"
        >
          {cover ? (
            <img src={toPlayableUrl(cover)} alt="" className="size-full object-cover" />
          ) : (
            <Artwork path={first.path} version={first.modified} width={256} className="size-full" />
          )}
          <span className="absolute inset-0 flex items-center justify-center gap-2 bg-black/65 text-[12px] text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <Icon name="images" size={16} />
            Change
          </span>
        </button>

        <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
          {fields.map((field, at) => {
            const value = shared(songs, field.read);
            return (
              <label key={field.tag} className={cn('block', !field.number && 'col-span-2')}>
                <span className="mb-1 block text-[12px] text-fg-muted">{field.label}</span>
                <DialogField
                  autoFocus={at === 0}
                  value={typed[field.tag] ?? value ?? ''}
                  placeholder={value === null ? 'Several values' : ''}
                  inputMode={field.number ? 'numeric' : undefined}
                  className="py-2 text-[13px]"
                  onChange={(event) => {
                    const { value: next } = event.target;
                    setTyped(({ [field.tag]: _, ...rest }) =>
                      next === value ? rest : { ...rest, [field.tag]: next },
                    );
                  }}
                />
              </label>
            );
          })}
        </div>
      </div>
      {failed && (
        <p role="alert" className="mt-4 text-[13px] text-danger">
          {failed}
        </p>
      )}
    </Dialog>
  );
}
