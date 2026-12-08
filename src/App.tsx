import { useState } from 'react';
import { Search } from './screens/Search';

type Tab = 'search' | 'playlist' | 'ranking' | 'settings';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'search', label: 'Buscar', icon: '⌕' },
  { id: 'playlist', label: 'Playlist', icon: '≡' },
  { id: 'ranking', label: 'Ranking', icon: '★' },
  { id: 'settings', label: 'Ajustes', icon: '⚙' },
];

export function App() {
  const [tab, setTab] = useState<Tab>('search');

  return (
    <div className="app">
      <header className="topbar">
        <h1>Mixer</h1>
      </header>

      <main className="layout">
        {/* Mobile shows one pane per tab; desktop keeps the playlist column always visible. */}
        <div className={`pane main ${tab !== 'playlist' ? 'show' : ''}`}>
          {tab === 'ranking' || tab === 'settings' ? (
            <p className="muted center hint">Em breve.</p>
          ) : (
            <Search />
          )}
        </div>
        <aside className={`pane side ${tab === 'playlist' ? 'show' : ''}`}>
          <h2 className="side-title">Playlist</h2>
          <p className="muted center hint">A montagem da playlist chega no passo 2.</p>
        </aside>
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <span className="tab-icon">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
