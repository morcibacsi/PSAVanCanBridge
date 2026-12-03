import {useEffect, useRef, useState} from 'react';
import {nativeSettings, createLoaderStore} from './setup/nacSettings';
import {LOADER_VERSION} from './setup/loader';
import HomePage from './pages/HomePage';
import ReloadPage from './pages/ReloadPage';
import DiagnosticsPage from './pages/DiagnosticsPage';
import CarStatusPage from './pages/CarStatusPage';
import SetupPage from './pages/SetupPage';
import DashboardPage from './pages/DashboardPage';
import TelecodingPage from './pages/TelecodingPage';
import MultimediaPage from './pages/MultimediaPage';
import {createDemoBridge} from './setup/bridge';
import NacFrame from './nac/NacFrame';
import {DEFAULT_THEME} from './theme';

const PAGES = {reload: ReloadPage, diagnostics: DiagnosticsPage, carStatus: CarStatusPage, setup: SetupPage,
    dashboard: DashboardPage, telecoding: TelecodingPage, multimedia: MultimediaPage};

// Pages opened from the Reload app page (not listed on Home); back returns there.
const RELOAD_TOOLS = {carStatus: true, diagnostics: true};
// While the bridge can't be reached, Home asks it again this often (GET nacUrl).
export const BRIDGE_RECHECK_MS = 5000;

// Every page owns the whole screen through the shared Frame (top bar, back and scrolling);
// back returns Home (or Reload app for its tools), which resets the page's state.
// A notice that needs an answer (a newer app, the loader update): a dialog in the middle of the
// screen over a dimmed app, large enough to read and tap while driving. buttons: [label, onClick,
// primary, disabled].
function Popup({id, title, text, buttons}) {
    return <div className="app-popup">
        <div className="app-popup-cell">
            <div className="app-popup-box" role="dialog" aria-modal="true" aria-label={title} data-testid={id}>
                <div className="app-popup-title">{title}</div>
                <div className="app-popup-text">{text}</div>
                <div className="app-popup-btns">{buttons.map(item => <button type="button" key={item[0]}
                    className={item[2] ? 'app-popup-primary' : ''} disabled={!!item[3]} onClick={item[1]}>{item[0]}</button>)}</div>
            </div>
        </div>
    </div>;
}

export default function App({platform, theme}) {
    const [page, setPage] = useState('home');
    // The NAC settings page (nac/nacPage.js; only from the NAC app service): asked for each time
    // Home opens (null: no button), loaded on a tap, then shown over the app until its Back.
    const [nacInfo, setNacInfo] = useState(null);
    const [nacLoading, setNacLoading] = useState(false);
    const [nacText, setNacText] = useState(null);
    const [nacProblem, setNacProblem] = useState('');
    const nacLoad = useRef(null);
    useEffect(() => {
        if (!platform.nacPage || page !== 'home' || nacText !== null) { return undefined; }
        const cancel = platform.nacPage.check(info => setNacInfo(info));
        return () => {
            cancel();
            if (nacLoad.current) { nacLoad.current(); nacLoad.current = null; setNacLoading(false); }
        };
    }, [page, nacText]);
    function openNac() {
        if (nacLoad.current) { return; }
        setNacProblem('');
        setNacLoading(true);
        nacLoad.current = platform.nacPage.load((error, text) => {
            nacLoad.current = null;
            setNacLoading(false);
            if (error) { setNacProblem(error.message); } else { setNacText(text); }
        });
    }
    function closeNac(error) {
        setNacText(null);
        if (error) { setNacProblem(error.message); }
    }
    const [resume, setResume] = useState(null);
    const [loaderUpdated, setLoaderUpdated] = useState(null);
    // A newer app arrived from the bridge after this one was loaded (platform.checkForUpdate).
    const [newerApp, setNewerApp] = useState(false);
    const [reloading, setReloading] = useState(false);
    useEffect(() => {
        if (!platform.checkForUpdate) { return; }
        platform.checkForUpdate(() => setNewerApp(true));
    }, []);
    function reloadNewer() {
        if (reloading) { return; }
        setReloading(true);
        platform.reload(error => { setReloading(false); if (error) { setNewerApp(true); } });
    }
    // One bridge per app run, so demo settings survive leaving and reopening Setup.
    // The NAC platform supplies the WebSocket bridge; the PC preview uses the demo bridge.
    const [bridge] = useState(() => platform.bridge || createDemoBridge());
    // false while the bridge can't be reached (setup/bridgeStatus.js); the demo bridge has no status
    const [online, setOnline] = useState(() => (bridge.online ? bridge.online() : null));
    useEffect(() => (bridge.onStatus ? bridge.onStatus(setOnline) : undefined), []);
    // Offline on Home: ask again now and then, so the tiles come back when the bridge does. A
    // failed check changes nothing, so it bumps `recheck` to schedule the next one.
    const [recheck, setRecheck] = useState(0);
    useEffect(() => {
        if (online !== false || page !== 'home') { return undefined; }
        let cancel = null;
        const timer = setTimeout(() => {
            cancel = bridge.request('GET', 'nacUrl', null, () => { cancel = null; setRecheck(n => n + 1); });
        }, BRIDGE_RECHECK_MS);
        return () => { clearTimeout(timer); if (cancel) { cancel(); } };
    }, [online, page, recheck]);
    // Back on Home from another page: ask the bridge once, so a bridge that went away while that
    // page made no calls (Telecoding, Car status, Diagnostics) is seen before a tile is tapped.
    // Not at start-up, where the GET nacUrl below already asks.
    const lastPage = useRef(page);
    useEffect(() => {
        const from = lastPage.current;
        lastPage.current = page;
        if (page !== 'home' || from === 'home' || !bridge.onStatus || online === false) { return undefined; }
        const cancel = bridge.request('GET', 'nacUrl', null, () => {});
        return () => cancel();
    }, [page]);
    // On the NAC, ask the bridge once whether a loader setup is in progress: if so, open Setup
    // and resume the wizard where it left off after the step-1 restart. Otherwise, if the loader
    // this NAC already uses is an older version of ours, update it in place (a cheap native read,
    // no telecode) so the user never has to hunt for "Update loader"; the new loader applies on
    // the next restart. Missing or foreign stored values are left untouched.
    const alive = useRef(true);
    useEffect(() => {
        alive.current = true;
        const settings = (!platform.preview && !bridge.demo) ? nativeSettings() : null;
        if (!settings) { return () => { alive.current = false; }; }
        const store = createLoaderStore(settings);
        let cancel = null;
        let updateCancel = null;
        function updateOutdatedLoader() {
            store.read((error, info) => {
                if (!alive.current || error || !info) { return; }
                // Only replace our own older loader; never a missing (not set up) or foreign value.
                if (info.version !== null && info.version < LOADER_VERSION) {
                    updateCancel = store.install((problem, done) => {
                        if (alive.current && !problem && done) { setLoaderUpdated(LOADER_VERSION); }
                    });
                }
            });
        }
        cancel = bridge.request('GET', 'nacUrl', null, (error, status) => {
            if (!alive.current) { return; }
            if (!error && status && status.wizard && status.wizard.ip) {
                setResume({ip: status.wizard.ip});
                setPage('setup');
            } else {
                updateOutdatedLoader();
            }
        });
        return () => { alive.current = false; if (cancel) { cancel(); } if (updateCancel) { updateCancel(); } };
    }, []);
    const Page = PAGES[page];
    // While the NAC page is open the app below is not rendered (one Preact app at a time on the
    // NAC); Back brings Home back as it was, notices included.
    if (nacText !== null) {
        return <div className="app-shell"><NacFrame page={nacText} theme={theme || DEFAULT_THEME} onClose={closeNac} /></div>;
    }
    return <div className="app-shell">
        {newerApp && loaderUpdated === null ? <Popup id="newer-app"
            title={reloading ? 'Loading the newer app...' : 'A newer app has arrived from the bridge.'}
            text="Reload now to start it, or keep this one until the next start."
            buttons={[['Reload now', reloadNewer, true, reloading], ['Later', () => setNewerApp(false), false, reloading]]} /> : null}
        {loaderUpdated !== null ? <Popup id="loader-updated"
            title={'NAC loader updated to v' + loaderUpdated + '.'}
            text="It takes effect after the next NAC restart."
            buttons={[['Dismiss', () => setLoaderUpdated(null), true]]} /> : null}
        {Page ? <Page platform={platform} bridge={bridge} onOpen={setPage}
            resume={page === 'setup' ? resume : null}
            onExit={() => { setResume(null); setPage(RELOAD_TOOLS[page] ? 'reload' : 'home'); }} /> :
        <HomePage open={setPage} preview={platform.preview} offline={online === false}
            nac={nacInfo || nacProblem ? {title: nacInfo ? nacInfo.title : 'NAC', busy: nacLoading, problem: nacProblem,
                onOpen: openNac} : null} />}</div>;
}
