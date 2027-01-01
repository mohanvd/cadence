import type { DiscordSettings } from '@/store/discordStore';
import { ask, on } from './core';

export type DiscordStatus = 'off' | 'idle' | 'waiting' | 'showing' | 'refused';

export const setDiscordPresence = (settings: DiscordSettings): Promise<null> =>
  ask('discord_presence', null, { settings });
export const discordStatus = (): Promise<DiscordStatus> =>
  ask<DiscordStatus>('discord_status', 'off');

/** What Windows shows in the panel behind the volume keys. */
export interface NowPlaying {
  /** Empty when nothing is open. */
  title: string;
  subtitle: string;
  album: string;
  /** The music card has a place for an artist and an album; the film one does not. */
  music: boolean;
  playing: boolean;
  duration: number;
  position: number;
  hasNext: boolean;
  hasPrevious: boolean;
  artwork: string;
}

export const setNowPlaying = (playing: NowPlaying): Promise<null> =>
  ask('now_playing', null, { playing });

/** The panel's own buttons, and the media keys. */
export const onNowPlaying = (handler: (action: string) => void): (() => void) =>
  on<string>('now-playing', handler);
