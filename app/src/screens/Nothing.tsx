import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Icon, type IconName } from '@/components/ui/icons';
import { addFolder } from '@/features/pick';
import { useLibraryStore } from '@/store/libraryStore';

/** A page with nothing in it yet: what would be here, and how to get it here. */
export function Nothing({
  icon,
  title,
  text,
  children,
}: {
  icon: IconName;
  title: string;
  text: string;
  /** What to press. Adding a folder, unless this page is filled some other way. */
  children?: ReactNode;
}) {
  const scanning = useLibraryStore((state) => state.scanning);
  return (
    <div className="flex flex-col items-center gap-4 py-[clamp(40px,14vh,140px)] text-center">
      <span className="grid size-16 place-items-center rounded-[10px] bg-surface-2 text-fg-subtle">
        <Icon name={icon} size={30} />
      </span>
      <div>
        <h2 className="text-[15px] font-semibold text-fg">{scanning ? 'Looking through your folders' : title}</h2>
        <p className="mx-auto mt-1 max-w-[46ch] text-fg-muted">{text}</p>
      </div>
      {children ?? <Button variant="accent" onClick={() => void addFolder()}>Add a folder</Button>}
    </div>
  );
}
