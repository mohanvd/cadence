import * as React from 'react';
import { Icon, type IconName } from '@/components/ui/icons';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export interface HitProps extends Omit<React.ComponentPropsWithoutRef<'button'>, 'children'> {
  label: string;
  icon: IconName;
  shortcut?: string;
  /** On, for a button that is one of two states. */
  pressed?: boolean;
  /** A mode, which shows that it is on by a dot and the colour of what is playing. */
  dot?: boolean;
  size?: number;
}

/** An icon that can be pressed: 36 pixels square, whatever is drawn inside. */
export const Hit = React.forwardRef<HTMLButtonElement, HitProps>(
  ({ label, icon, shortcut, pressed, dot = false, size = 18, className, ...props }, ref) => (
    <Tooltip label={label} {...(shortcut ? { shortcut } : {})}>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-[6px] text-fg-soft transition-colors duration-[120ms]',
          'hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-40',
          pressed && (dot ? 'relative text-live hover:text-live' : 'text-accent hover:text-accent'),
          className,
        )}
        {...props}
      >
        <Icon name={icon} size={size} />
        {dot && pressed && (
          <span aria-hidden className="absolute bottom-[3px] left-1/2 size-1 -translate-x-1/2 rounded-full bg-live" />
        )}
      </button>
    </Tooltip>
  ),
);
Hit.displayName = 'Hit';
