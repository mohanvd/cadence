import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * A real slider with nothing drawn on it.
 *
 * It lies over whatever is: bars, a waveform, a line. The pointer, the keyboard
 * and a screen reader all meet an ordinary range input. Its thumb is one pixel
 * wide, so where it is pressed is the value it takes.
 */
export const HiddenRange = React.forwardRef<
  HTMLInputElement,
  Omit<React.ComponentPropsWithoutRef<'input'>, 'type'>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    type="range"
    className={cn(
      'absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-[4px] bg-transparent disabled:cursor-default',
      '[&::-webkit-slider-runnable-track]:h-full',
      '[&::-webkit-slider-thumb]:h-full [&::-webkit-slider-thumb]:w-px [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:opacity-0',
      className,
    )}
    {...props}
  />
));
HiddenRange.displayName = 'HiddenRange';
