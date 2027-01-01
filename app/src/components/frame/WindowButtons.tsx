import * as React from 'react';
import { closeWindow, minimise, onMaximised, showSnapLayouts, toggleMaximise } from '@/desktop';
import { cn } from '@/lib/utils';

/** How long to rest on the maximise button before Windows offers its layouts. */
const REST_MS = 450;

/* Windows' own glyphs, from the font it draws its caption buttons with. */
const GLYPH = { minimise: '\uE921', maximise: '\uE922', restore: '\uE923', close: '\uE8BB' };

function useWindowInFront(): boolean {
  const [front, setFront] = React.useState(() => document.hasFocus());
  React.useEffect(() => {
    const look = () => setFront(document.hasFocus());
    window.addEventListener('focus', look);
    window.addEventListener('blur', look);
    return () => {
      window.removeEventListener('focus', look);
      window.removeEventListener('blur', look);
    };
  }, []);
  return front;
}

/**
 * Minimise, maximise and close, as every other window on the desktop has them.
 *
 * The sizes, glyphs and colours are Windows 11's and not the theme's, down to
 * the red close button and the dimming when another window is in front.
 */
export function WindowButtons({ className }: { className?: string }) {
  const [maximised, setMaximised] = React.useState(false);
  const front = useWindowInFront();
  const resting = React.useRef<number | undefined>(undefined);
  const leave = () => window.clearTimeout(resting.current);

  React.useEffect(() => onMaximised(setMaximised), []);
  React.useEffect(() => leave, []);

  return (
    <div className={cn('flex shrink-0 self-start', front ? 'text-white' : 'text-white/40', className)}>
      <Caption label="Minimise" glyph={GLYPH.minimise} title="Minimise" onClick={minimise} />
      <Caption
        label={maximised ? 'Restore' : 'Maximise'}
        glyph={maximised ? GLYPH.restore : GLYPH.maximise}
        onClick={() => {
          leave();
          toggleMaximise();
        }}
        /* Windows shows Snap Layouts over a maximise button it drew itself.
           It did not draw this one, so it is asked. */
        onPointerEnter={() => {
          leave();
          resting.current = window.setTimeout(showSnapLayouts, REST_MS);
        }}
        onPointerLeave={leave}
      />
      <Caption label="Close" glyph={GLYPH.close} title="Close" onClick={closeWindow} close />
    </div>
  );
}

function Caption({
  label,
  glyph,
  close = false,
  ...props
}: { label: string; glyph: string; close?: boolean } & React.ComponentPropsWithoutRef<'button'>) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cn(
        'grid h-8 w-[46px] cursor-default place-items-center text-[10px] leading-none outline-offset-[-2px] hover:text-white',
        close
          ? 'hover:bg-[#c42b1c] active:bg-[#c42b1c]/90 active:text-white/70'
          : 'hover:bg-white/[0.06] active:bg-white/[0.04] active:text-white/80',
      )}
      style={{ fontFamily: "'Segoe Fluent Icons', 'Segoe MDL2 Assets'" }}
      {...props}
    >
      <span aria-hidden>{glyph}</span>
    </button>
  );
}
