import * as React from 'react';
import { create } from 'zustand';
import { Dialog, DialogField } from '@/components/ui/dialog';
import type { Song } from '@/lib/library';
import { notify } from '@/store/noticeStore';
import { usePlaylistStore, type Playlist } from '@/store/playlistStore';
import { useSession } from '@/store/sessionStore';
import { useViewStore } from '@/store/viewStore';
import { EditDetails } from './EditDetails';

/**
 * The dialogs any list can ask for.
 *
 * Kept in one place and drawn once, by the window. A menu closes as its item is
 * chosen, and would take a dialog of its own with it.
 */
type Asked =
  | { kind: 'details'; songs: readonly Song[] }
  | { kind: 'new-playlist'; paths: string[] }
  | { kind: 'rename-playlist'; list: Playlist }
  | { kind: 'delete-playlist'; list: Playlist }
  | { kind: 'open-link' };

const useDialogs = create<{ asked: Asked | null }>(() => ({ asked: null }));

export const showDialog = (asked: Asked): void => useDialogs.setState({ asked });
const close = () => useDialogs.setState({ asked: null });

export function Dialogs() {
  const asked = useDialogs((state) => state.asked);
  switch (asked?.kind) {
    case 'details':
      return <EditDetails songs={asked.songs} onClose={close} />;
    case 'new-playlist':
      return <NewPlaylist paths={asked.paths} />;
    case 'rename-playlist':
      return <RenamePlaylist list={asked.list} />;
    case 'delete-playlist':
      return <DeletePlaylist list={asked.list} />;
    case 'open-link':
      return <OpenLink />;
    default:
      return null;
  }
}

function NewPlaylist({ paths }: { paths: string[] }) {
  const [name, setName] = React.useState('');
  const create = usePlaylistStore((state) => state.create);
  return (
    <Dialog
      title="New playlist"
      confirm="Create"
      ready={name.trim() !== ''}
      onCancel={close}
      onConfirm={() => {
        close();
        void create(name, paths).then((made) => {
          if (!made) return;
          if (paths.length === 0) useViewStore.getState().visit('playlists', made.id);
          else notify(`Added to ${made.name}`);
        });
      }}
    >
      <DialogField
        aria-label="Name"
        placeholder="Name"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
    </Dialog>
  );
}

function RenamePlaylist({ list }: { list: Playlist }) {
  const [name, setName] = React.useState(list.name);
  const rename = usePlaylistStore((state) => state.rename);
  return (
    <Dialog
      title="Rename playlist"
      confirm="Rename"
      ready={name.trim() !== ''}
      onCancel={close}
      onConfirm={() => {
        close();
        void rename(list.id, name);
      }}
    >
      <DialogField
        aria-label="Name"
        value={name}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setName(event.target.value)}
      />
    </Dialog>
  );
}

function DeletePlaylist({ list }: { list: Playlist }) {
  const remove = usePlaylistStore((state) => state.remove);
  return (
    <Dialog
      title={`Delete ${list.name}?`}
      description="The list goes. The music in it stays where it is."
      confirm="Delete"
      destructive
      onCancel={close}
      onConfirm={() => {
        close();
        const { view, visit } = useViewStore.getState();
        void remove(list.id).then(() => {
          if (view.page.id === list.id) visit('playlists');
        });
      }}
    />
  );
}

function OpenLink() {
  const [link, setLink] = React.useState('');
  const url = URL.canParse(link.trim()) ? new URL(link.trim()) : null;
  const ready = url?.protocol === 'http:' || url?.protocol === 'https:';
  return (
    <Dialog
      title="Open a link"
      description="The address of a video or audio file, not of a page that has one on it."
      confirm="Play"
      ready={ready}
      onCancel={close}
      onConfirm={() => {
        close();
        useSession.getState().openUrl(link.trim());
      }}
    >
      <DialogField
        type="url"
        aria-label="Link"
        placeholder="https://"
        value={link}
        onChange={(event) => setLink(event.target.value)}
      />
    </Dialog>
  );
}
