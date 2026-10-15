import React, {useState} from 'react';
import HomePage from './pages/HomePage';
import ReloadPage from './pages/ReloadPage';
import DiagnosticsPage from './pages/DiagnosticsPage';
import CarStatusPage from './pages/CarStatusPage';
import SetupPage from './pages/SetupPage';
import DashboardPage from './pages/DashboardPage';
import TelecodingPage from './pages/TelecodingPage';
import TapPanel from './components/TapPanel';

export default function App({platform}) {
    const [page, setPage] = useState('home');
    const [reloading, setReloading] = useState(false);
    const home = () => setPage('home');
    return (
        <div className={'app-shell' + (page === 'setup' || page === 'dashboard' || page === 'telecoding' ? ' setup-shell' : '')}>
            <header className="app-header">
                <span className="app-badge">{platform.preview ? 'NAC TOOLS · PC PREVIEW' : 'NAC TOOLS'}</span>
                {page !== 'home' && <button type="button" onClick={home} disabled={reloading}>Back to Home</button>}
            </header>
            <main>
                <TapPanel>
                    {page === 'home' && <HomePage open={setPage} />}
                    {page === 'reload' && <ReloadPage platform={platform} onBusy={setReloading} />}
                    {page === 'diagnostics' && <DiagnosticsPage platform={platform} />}
                    {page === 'carStatus' && <CarStatusPage />}
                    {page === 'setup' && <SetupPage />}
                    {page === 'dashboard' && <DashboardPage />}
                    {page === 'telecoding' && <TelecodingPage />}
                </TapPanel>
            </main>
        </div>
    );
}
