import {useEffect, useRef, useState} from 'react';
import {nativeSettings} from './setup/nacSettings';
import HomePage from './pages/HomePage';
import ReloadPage from './pages/ReloadPage';
import DiagnosticsPage from './pages/DiagnosticsPage';
import CarStatusPage from './pages/CarStatusPage';
import SetupPage from './pages/SetupPage';
import DashboardPage from './pages/DashboardPage';
import TelecodingPage from './pages/TelecodingPage';
import MultimediaPage from './pages/MultimediaPage';
import {createDemoBridge} from './setup/bridge';

const PAGES = {reload: ReloadPage, diagnostics: DiagnosticsPage, carStatus: CarStatusPage, setup: SetupPage,
    dashboard: DashboardPage, telecoding: TelecodingPage, multimedia: MultimediaPage};

// Pages opened from the Reload app page (not listed on Home); back returns there.
const RELOAD_TOOLS = {carStatus: true, diagnostics: true};

// Every page owns the whole screen through the shared Frame (top bar, back and scrolling);
// back returns Home (or Reload app for its tools), which resets the page's state.
export default function App({platform}) {
    const [page, setPage] = useState('home');
    const [resume, setResume] = useState(null);
    // One bridge per app run, so demo settings survive leaving and reopening Setup.
    // The NAC platform supplies the WebSocket bridge; the PC preview uses the demo bridge.
    const [bridge] = useState(() => platform.bridge || createDemoBridge());
    // On the NAC, ask the bridge once whether a loader setup is in progress; if so, open Setup
    // on the NAC app section so the wizard continues where it left off after the step-1 restart.
    const alive = useRef(true);
    useEffect(() => {
        alive.current = true;
        let cancel = null;
        if (!platform.preview && !bridge.demo && nativeSettings()) {
            cancel = bridge.request('GET', 'nacUrl', null, (error, status) => {
                if (alive.current && !error && status && status.wizard && status.wizard.ip) {
                    setResume({ip: status.wizard.ip});
                    setPage('setup');
                }
            });
        }
        return () => { alive.current = false; if (cancel) { cancel(); } };
    }, []);
    const Page = PAGES[page];
    return <div className="app-shell">{Page ? <Page platform={platform} bridge={bridge} onOpen={setPage}
        resume={page === 'setup' ? resume : null}
        onExit={() => { setResume(null); setPage(RELOAD_TOOLS[page] ? 'reload' : 'home'); }} /> :
        <HomePage open={setPage} preview={platform.preview} />}</div>;
}
