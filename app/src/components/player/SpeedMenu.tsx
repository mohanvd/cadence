import {
  MenuItem,
  MenuSeparator,
  MenuSlider,
  Popover,
  PopoverContent,
  PopoverTrigger,
  useExclusiveMenu,
} from '@/components/ui/popover';
import { Icon } from '@/components/ui/icons';
import { Tooltip } from '@/components/ui/tooltip';
import { formatSpeed } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePlaybackRate, usePlayerActions } from '@/store/playerStore';

/** The speeds a lecture has on its bar, one press away. */
export const LECTURE_SPEEDS = [1, 1.25, 1.5, 1.75, 2];
const SPEEDS = [0.5, 0.75, ...LECTURE_SPEEDS, 2.5, 3];

export const isSpeed = (rate: number, speed: number): boolean => Math.abs(rate - speed) < 0.01;

/** The speed, and the way to any other. */
export function SpeedMenu({
  besideBar = false,
  className,
}: {
  /** Next to the five above, so it says a speed only when it is none of them. */
  besideBar?: boolean;
  className?: string;
}) {
  const menu = useExclusiveMenu('speed');
  const rate = usePlaybackRate();
  const { setRate } = usePlayerActions();
  const onBar = besideBar && LECTURE_SPEEDS.some((speed) => isSpeed(rate, speed));

  return (
    <Popover {...menu}>
      <Tooltip label={besideBar ? 'Other speeds' : 'Speed'} shortcut="Shift + .">
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Speed, ${formatSpeed(rate)}`}
            className={cn(
              'grid shrink-0 place-items-center font-semibold tabular-nums transition-colors duration-[120ms]',
              className,
            )}
          >
            {onBar ? <Icon name="submenu" size={16} className="-rotate-90" /> : formatSpeed(rate)}
          </button>
        </PopoverTrigger>
      </Tooltip>

      <PopoverContent className="w-52">
        {SPEEDS.map((speed) => (
          <MenuItem key={speed} active={isSpeed(rate, speed)} onSelect={() => setRate(speed)}>
            {formatSpeed(speed)}
          </MenuItem>
        ))}
        <MenuSeparator />
        {/* Some lecturers sit right between 1.5 and 1.75. */}
        <MenuSlider
          label="Exactly"
          value={rate}
          min={0.25}
          max={4}
          step={0.05}
          format={formatSpeed}
          onChange={(next) => setRate(Math.round(next * 100) / 100)}
        />
      </PopoverContent>
    </Popover>
  );
}
