import { pickFolder, pickMediaFile } from '@/desktop';
import { useLibraryStore } from '@/store/libraryStore';
import { notify, reasonOf } from '@/store/noticeStore';
import { useSession } from '@/store/sessionStore';

/** Ask for a folder and watch it. */
export async function addFolder(): Promise<void> {
  const folder = await pickFolder();
  if (!folder) return;
  try {
    const added = await useLibraryStore.getState().addFolder(folder);
    if (!added) notify('That folder is already in the library');
  } catch (err) {
    notify(reasonOf(err));
  }
}

/** Ask for a file and play it. */
export async function openFile(): Promise<void> {
  const path = await pickMediaFile();
  if (path) useSession.getState().openPath(path);
}
