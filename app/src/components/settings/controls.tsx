import * as React from 'react';
import { Hit } from '@/components/ui/hit';
import { cn } from '@/lib/utils';

/**
 * The few controls the Settings screen is built from.
 *
 * Deliberately few. Every setting in Terso is one of four things: on or off,
 * one of a handful, a value along a range, or an action. A screen with four
 * kinds of control is a screen whose every row can be read the same way.
 */

/** A titled run of rows: one subject, like "Skipping" or "Resume". */
export function SettingsGroup({
  title,
  children,
  footnote,
}: {
  title?: string;
  children: React.ReactNode;
  footnote?: React.ReactNode;
}) {
  return (
    // A search leaves out the groups with no row left in them.
    <section className="mb-9 not-has-[[data-setting-row]]:hidden">
      {title && <h3 className="mb-1 text-[15px] font-semibold text-fg">{title}</h3>}
      <div className="divide-y divide-line">{children}</div>
      {footnote && <p className="mt-2 text-[12px] text-fg-muted">{footnote}</p>}
    </section>
  );
}

/**
 * One setting: what it is on the left, the control on the right.
 *
 * `onReset` shows a small undo beside the control when the setting is not at
 * its default, so a change can be taken back without remembering what it was.
 * `stacked` puts the control under the words, for the ones too wide to sit
 * beside them: swatches, sliders, a list.
 */
export function SettingRow({
  label,
  description,
  children,
  onReset,
  stacked = false,
  id,
}: {
  label: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  onReset?: (() => void) | undefined;
  stacked?: boolean;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={cn(
        'flex gap-x-6 gap-y-3 py-3.5',
        stacked ? 'flex-col' : 'items-center justify-between max-[699px]:flex-wrap',
      )}
    >
      <div className={cn('min-w-0 flex-1', !stacked && 'max-[699px]:min-w-60')}>
        <div className="text-[14px] text-fg">{label}</div>
        {description && (
          <div className="mt-0.5 text-fg-muted">{description}</div>
        )}
      </div>
      <div className={cn('flex items-center gap-2', stacked ? 'w-full' : 'shrink-0')}>
        {onReset && (
          <Hit label="Put back the default" icon="rewind" size={14} onClick={onReset} className="size-7 text-fg-muted" />
        )}
        {children}
      </div>
    </div>
  );
}

/** On or off. */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full border transition-colors duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:cursor-not-allowed disabled:opacity-40',
        checked ? 'border-transparent bg-accent' : 'border-line-strong bg-surface-3',
      )}
    >
      <span
        className={cn(
          'block size-4 rounded-full transition-transform duration-200 ease-[var(--cd-ease)]',
          checked ? 'translate-x-[18px] bg-[var(--color-accent-fg)]' : 'translate-x-[2px] bg-fg-muted',
        )}
      />
    </button>
  );
}

export interface Choice<T extends string | number> {
  value: T;
  label: string;
}

/**
 * One of several that belong together, by the arrow keys. Tab goes to the one
 * that is on and then past them all, as it does everywhere else in Windows.
 */
export function onRadioKeys(event: React.KeyboardEvent<HTMLElement>): void {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!by) return;
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const next = radios[(radios.indexOf(document.activeElement as HTMLElement) + by + radios.length) % radios.length];
  event.preventDefault();
  next?.focus();
  next?.click();
}

/** One of a handful, side by side, so every choice is visible at once. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  wrap = false,
}: {
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  label: string;
  wrap?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onRadioKeys}
      className={cn(
        'inline-flex max-w-full gap-0.5 rounded-[6px] bg-surface-2 p-0.5',
        wrap && 'flex-wrap',
      )}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || !options.some((other) => other.value === value) ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'h-7 rounded-[5px] px-3 whitespace-nowrap transition-colors duration-[120ms]',
              on
                ? 'bg-selected text-fg'
                : 'text-fg-muted hover:text-fg',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** A plain button for an action: rescan, restart, reset. */
export function ActionButton({
  children,
  onClick,
  tone = 'default',
  disabled = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  tone?: 'default' | 'accent' | 'danger';
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex h-8 items-center gap-2 rounded-[6px] px-3 font-semibold whitespace-nowrap transition-colors',
        'disabled:pointer-events-none disabled:opacity-40',
        tone === 'accent' && 'bg-accent text-accent-fg hover:bg-accent-hover',
        tone === 'danger' && 'bg-surface-2 text-danger hover:bg-hover',
        tone === 'default' && 'bg-surface-2 text-fg hover:bg-hover',
      )}
    >
      {children}
    </button>
  );
}

/**
 * An action that asks to be pressed twice, for the ones that cannot be undone
 * by pressing something else: resetting everything. A dialog would be a whole
 * second screen for one question; a button that says "Press again to reset"
 * for three seconds is the question, asked where the finger already is.
 */
export function ConfirmButton({
  children,
  confirm,
  onConfirm,
}: {
  children: React.ReactNode;
  confirm: string;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = React.useState(false);
  React.useEffect(() => {
    if (!armed) return undefined;
    const timer = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  return (
    <ActionButton
      tone="danger"
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
    >
      {armed ? confirm : children}
    </ActionButton>
  );
}
