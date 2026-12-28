import { Hit } from '@/components/ui/hit';
import { useTrail } from '@/store/viewStore';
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
      <span className="h-full flex-1" data-tauri-drag-region />
      {buttons && <WindowButtons />}
    </header>
  );
}
