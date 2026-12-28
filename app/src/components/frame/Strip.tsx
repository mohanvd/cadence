import { Hit } from '@/components/ui/hit';
import { Icon } from '@/components/ui/icons';
import { useTrail, useViewStore } from '@/store/viewStore';
import { WindowButtons } from './WindowButtons';

/** The top of the page: where you have been, and the window's own buttons. */
export function Strip({ buttons }: {
  /** The window's buttons, unless the queue has them. */
  buttons: boolean;
}) {
  const { canBack, canForward, back, forward } = useTrail();
  return (
    <header
      data-tauri-drag-region
      className="flex h-[var(--cd-titlebar)] shrink-0 items-center pl-5 select-none max-[899px]:pl-2"
    >
      <Hit label="Back" icon="back" onClick={back} disabled={!canBack} />
      <Hit label="Forward" icon="forwardArrow" onClick={forward} disabled={!canForward} />
      <span className="h-full min-w-2 flex-1" data-tauri-drag-region />
      <button
        type="button"
        aria-keyshortcuts="Control+K"
        onClick={() => useViewStore.getState().setSearch(true)}
        className="flex h-8 w-[min(420px,60%)] min-w-0 items-center gap-2.5 rounded-[6px] bg-surface-2 px-2.5 text-left text-fg-muted transition-colors duration-[120ms] hover:bg-hover hover:text-fg"
      >
        <Icon name="search" size={16} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">Search or type a command</span>
        <span className="shrink-0 text-[12px] max-[699px]:hidden">Ctrl K</span>
      </button>
      <span className="h-full min-w-2 flex-1" data-tauri-drag-region />
      {buttons && <WindowButtons />}
    </header>
  );
}
