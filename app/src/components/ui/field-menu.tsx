import * as React from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { PortalContainerProvider } from '@/components/ui/portal-container';
import { clipboardText } from '@/desktop';
import { fieldOf, type Field } from '@/lib/fields';

/** What a field can do now, asked when its menu opens. */
interface Asked {
  field: Field;
  picked: boolean;
  full: boolean;
  fixed: boolean;
}

/* The old commands and not the field's value: they are what Ctrl+Z knows how to
   take back, and what tells React that something was typed. */
const edit = (command: string, words?: string) => document.execCommand(command, false, words);

/**
 * The menu of every text field, in place of the one Edge draws.
 *
 * One for the whole window. It hangs from a mark that nobody sees, which is
 * handed the press wherever a field was pressed.
 */
export function FieldMenu() {
  const mark = React.useRef<HTMLSpanElement>(null);
  const chosen = React.useRef<(() => void) | null>(null);
  /** The field whose menu is open. */
  const asking = React.useRef<Field | null>(null);
  const [asked, setAsked] = React.useState<Asked | null>(null);

  React.useEffect(() => {
    const onMenu = (event: MouseEvent) => {
      const field = fieldOf(event.target);
      if (!field) return;
      event.preventDefault();
      event.stopPropagation();
      // A number field will not say what is picked in it.
      const picked = field.selectionStart === null || field.selectionStart !== field.selectionEnd;
      setAsked({
        field,
        picked: picked && field.value !== '',
        full: field.value !== '',
        fixed: field.readOnly || field.disabled,
      });
      chosen.current = null;
      asking.current = field;
      const { clientX, clientY } = event;
      mark.current?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }));
    };
    /* The menu takes the keyboard, and a field that is saved or shut when it is
       left would be gone before Paste. It has not been left, so it is not told. */
    const onLeave = (event: FocusEvent) => {
      if (asking.current && event.target === asking.current) event.stopImmediatePropagation();
    };
    window.addEventListener('contextmenu', onMenu, true);
    window.addEventListener('blur', onLeave, true);
    window.addEventListener('focusout', onLeave, true);
    return () => {
      window.removeEventListener('contextmenu', onMenu, true);
      window.removeEventListener('blur', onLeave, true);
      window.removeEventListener('focusout', onLeave, true);
    };
  }, []);

  /* Done once the menu has gone and the field has the keyboard again, because
     each of these acts on whatever has it. */
  const then = (act: () => void) => () => void (chosen.current = act);

  return (
    <PortalContainerProvider container={document.fullscreenElement as HTMLElement | null}>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <span ref={mark} hidden />
        </ContextMenuTrigger>
        <ContextMenuContent
          className="z-[300] min-w-40"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            asked?.field.focus({ preventScroll: true });
            asking.current = null;
            chosen.current?.();
            chosen.current = null;
          }}
        >
          <ContextMenuItem
            className="pl-2.5"
            shortcut="Ctrl X"
            disabled={!asked?.picked || asked.fixed}
            onSelect={then(() => edit('cut'))}
          >
            Cut
          </ContextMenuItem>
          <ContextMenuItem
            className="pl-2.5"
            shortcut="Ctrl C"
            disabled={!asked?.picked}
            onSelect={then(() => edit('copy'))}
          >
            Copy
          </ContextMenuItem>
          <ContextMenuItem
            className="pl-2.5"
            shortcut="Ctrl V"
            disabled={asked?.fixed ?? true}
            onSelect={then(() => void clipboardText().then((words) => words && edit('insertText', words)))}
          >
            Paste
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            className="pl-2.5"
            shortcut="Ctrl A"
            disabled={!asked?.full}
            onSelect={then(() => asked?.field.select())}
          >
            Select all
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </PortalContainerProvider>
  );
}
