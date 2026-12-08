import { useEffect, useState } from 'react';
import { currentPlaylist, useCurrentPlaylist } from './data/playlist';
import type { RankItem } from './data/ranking';
import { PlaylistPanel } from './screens/PlaylistPanel';
import { Ranking } from './screens/Ranking';
import { Search, type SearchIntent } from './screens/Search';
import { Settings } from './screens/Settings';

type Tab = 'search' | 'playlist' | 'ranking' | 'settings';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'search', label: 'Buscar', icon: '⌕' },
  { id: 'playlist', label: 'Playlist', icon: '≡' },
  { id: 'ranking', label: 'Ranking', icon: '★' },
  { id: 'settings', label: 'Ajustes', icon: '⚙' },
];

export function App() {
  const [tab, setTab] = useState<Tab>('search');
  const count = useCurrentPlaylist()?.tracks.length ?? 0;
  const [intent, setIntent] = useState<SearchIntent>();

  const openInSearch = (target: RankItem['target']) => {
    setIntent({ ...target, nonce: Date.now() });
    setTab('search');
  };

  useEffect(() => {
    currentPlaylist(); // creates the first playlist on first run
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <h1>Mixer</h1>
      </header>

      <main className="layout">
        {/* Mobile shows one pane per tab; desktop keeps the playlist column always visible. */}
        <div className={`pane main ${tab !== 'playlist' ? 'show' : ''}`}>
          {/* Search stays mounted so its filters survive tab switches. */}
          <div hidden={tab === 'ranking' || tab === 'settings'}>
            <Search intent={intent} />
          </div>
          {tab === 'ranking' && <Ranking onOpen={openInSearch} />}
          {tab === 'settings' && <Settings />}
        </div>
        <aside className={`pane side ${tab === 'playlist' ? 'show' : ''}`}>
          <PlaylistPanel />
        </aside>
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <span className="tab-icon">{t.icon}</span>
            {t.label}
            {t.id === 'playlist' && count > 0 && <span className="badge">{count}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}
