import * as React from 'react';
import { Icon } from '@/components/ui/icons';
import { Mark } from '@/components/ui/mark';
import { closeMenus } from '@/components/ui/popover';
import { closeWindow, minimise, onMaximised, toggleMaximise } from '@/desktop';
import type { Section } from '@/lib/navigation';
import { usePage, useTrail, useView, useViewStore } from '@/store/viewStore';

const TABS: { section: Section; label: string }[] = [
  { section: 'home', label: 'Home' },
  { section: 'albums', label: 'Albums' },
  { section: 'songs', label: 'Songs' },
  { section: 'playlists', label: 'Playlists' },
];

/** The window's own title bar. The shell runs without one. */
export function TitleBar() {
  const [maximised, setMaximised] = React.useState(false);
  const { canBack, canForward, back, forward } = useTrail();
  const { section } = usePage();
  const { settings } = useView();
  const { visit, setSettings } = useViewStore.getState();
  React.useEffect(() => onMaximised(setMaximised), []);

  return (
    <header className="titlebar" data-tauri-drag-region>
      <span className="titlebar__mark" data-tauri-drag-region aria-hidden>
        <Mark size={18} cut="small" data-tauri-drag-region />
      </span>
      <div className="titlebar__history" data-tauri-drag-region>
        <button type="button" className="titlebar__arrow" onClick={back} disabled={!canBack} aria-label="Back">
          <Icon name="back" size={15} />
        </button>
        <button type="button" className="titlebar__arrow" onClick={forward} disabled={!canForward} aria-label="Forward">
          <Icon name="forwardArrow" size={15} />
        </button>
      </div>
      <nav className="titlebar__nav" aria-label="Sections" data-tauri-drag-region>
        {TABS.map((tab) => (
          <button
            key={tab.section}
            type="button"
            className="titlebar__tab"
            data-active={section === tab.section ? '' : undefined}
            onClick={() => {
              closeMenus();
              visit(tab.section);
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      <button
        type="button"
        className="titlebar__arrow titlebar__settings"
        data-active={settings ? '' : undefined}
        onClick={() => {
          closeMenus();
          setSettings(!settings);
        }}
        aria-label="Settings"
        aria-pressed={settings}
        title="Settings (Ctrl+,)"
      >
        <Icon name="settings" size={15} />
      </button>
      <div className="titlebar__controls">
        <button type="button" className="titlebar__btn" onClick={minimise} aria-label="Minimise">
          <Icon name="minimise" size={10} />
        </button>
        <button
          type="button"
          className="titlebar__btn"
          onClick={toggleMaximise}
          aria-label={maximised ? 'Restore' : 'Maximise'}
        >
          <Icon name={maximised ? 'restore' : 'maximise'} size={10} />
        </button>
        <button type="button" className="titlebar__btn titlebar__btn--close" onClick={closeWindow} aria-label="Close">
          <Icon name="closeWindow" size={10} />
        </button>
      </div>
    </header>
  );
}
