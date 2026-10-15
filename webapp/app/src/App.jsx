import React, {useState} from 'react';
import HomePage from './pages/HomePage';
import ReloadPage from './pages/ReloadPage';
import DiagnosticsPage from './pages/DiagnosticsPage';
import CarStatusPage from './pages/CarStatusPage';
import SetupPage from './pages/SetupPage';
import DashboardPage from './pages/DashboardPage';
import TelecodingPage from './pages/TelecodingPage';
import MultimediaPage from './pages/MultimediaPage';
import TapPanel from './components/TapPanel';
import {createDemoBridge} from './setup/bridge';

export default function App({platform}) {
    const [page, setPage] = useState('home');
    const [reloading, setReloading] = useState(false);
    // One bridge per app run, so demo settings survive leaving and reopening Setup.
    // A live WebSocket bridge can be supplied by the platform later.
    const [bridge] = useState(() => platform.bridge || createDemoBridge());
    const home = () => setPage('home');
    if (page === 'home') {
        return <div className="app-shell"><HomePage open={setPage} preview={platform.preview} /></div>;
    }
    if (page === 'setup') {
        // Setup owns the whole screen: its own top bar, back handling and scrolling.
        return <div className="app-shell"><SetupPage bridge={bridge} onExit={home} /></div>;
    }
    // Home, Setup, Dashboard, Telecoding and Multimedia own the whole screen: top bar, back handling and scrolling.
    if (page === 'dashboard') {
        return <div className="app-shell"><DashboardPage onExit={home} /></div>;
    }
    if (page === 'telecoding') {
        return <div className="app-shell"><TelecodingPage onExit={home} /></div>;
    }
    if (page === 'multimedia') {
        return <div className="app-shell"><MultimediaPage onExit={home} /></div>;
    }
    return (
        <div className="app-shell">
            <header className="app-header">
                <span className="app-badge">{platform.preview ? 'NAC TOOLS · PC PREVIEW' : 'NAC TOOLS'}</span>
                <button type="button" onClick={home} disabled={reloading}>Back to Home</button>
            </header>
            <main>
                <TapPanel>
                    {page === 'reload' && <ReloadPage platform={platform} onBusy={setReloading} />}
                    {page === 'diagnostics' && <DiagnosticsPage platform={platform} />}
                    {page === 'carStatus' && <CarStatusPage />}
                </TapPanel>
            </main>
        </div>
    );
}
