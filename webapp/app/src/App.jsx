import {useState} from 'react';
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
    // One bridge per app run, so demo settings survive leaving and reopening Setup.
    // The NAC platform supplies the WebSocket bridge; the PC preview uses the demo bridge.
    const [bridge] = useState(() => platform.bridge || createDemoBridge());
    const Page = PAGES[page];
    return <div className="app-shell">{Page ? <Page platform={platform} bridge={bridge} onOpen={setPage}
        onExit={() => setPage(RELOAD_TOOLS[page] ? 'reload' : 'home')} /> :
        <HomePage open={setPage} preview={platform.preview} />}</div>;
}
