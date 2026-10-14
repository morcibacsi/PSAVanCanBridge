import React, {useState} from 'react';
import HomePage from './pages/HomePage';
import ReloadPage from './pages/ReloadPage';
import DiagnosticsPage from './pages/DiagnosticsPage';
import CarStatusPage from './pages/CarStatusPage';

export default function App({platform}) {
    const [page, setPage] = useState('home');
    const [reloading, setReloading] = useState(false);
    const home = () => setPage('home');
    return (
        <div className="app-shell">
            <header className="app-header">
                <span className="app-badge">NAC TOOLS</span>
                {page !== 'home' && <button type="button" onClick={home} disabled={reloading}>Back to Home</button>}
            </header>
            <main>
                {page === 'home' && <HomePage open={setPage} />}
                {page === 'reload' && <ReloadPage platform={platform} onBusy={setReloading} />}
                {page === 'diagnostics' && <DiagnosticsPage platform={platform} />}
                {page === 'carStatus' && <CarStatusPage />}
            </main>
        </div>
    );
}
