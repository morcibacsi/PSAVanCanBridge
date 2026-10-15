import React, {useLayoutEffect, useRef, useState} from 'react';
import {dashboard} from '../dashboard/model';
import {car, fuel} from '../dashboard/sample';

export default function DashboardPage() {
    const [sample, setSample] = useState(true);
    const [section, setSection] = useState('overview');
    const [page, setPage] = useState(0);
    const [layout, setLayout] = useState({columns: 4, rows: 2});
    const screen = useRef(null);
    useLayoutEffect(() => {
        function measure() {
            if (!screen.current || !screen.current.clientWidth || !screen.current.clientHeight) { return; }
            const columns = Math.max(1, Math.min(4, Math.floor(screen.current.clientWidth / 185)));
            const rows = Math.max(1, Math.floor(screen.current.clientHeight / 84));
            setLayout(current => current.columns === columns && current.rows === rows ? current : {columns, rows});
        }
        measure();
        const timer = window.setTimeout(measure, 0);
        window.addEventListener('resize', measure, false);
        return () => { window.clearTimeout(timer); window.removeEventListener('resize', measure, false); };
    }, []);
    const model = dashboard(sample ? car : {}, sample ? fuel : null);
    const active = model.sections.filter(item => item.key === section)[0];
    const columns = section === 'alerts' ? Math.min(2, layout.columns) : layout.columns;
    const capacity = columns * layout.rows;
    const pages = Math.ceil(active.cards.length / capacity);
    const current = Math.min(page, pages - 1);
    return <section className="dashboard-page" aria-label="Bridge dashboard">
        <div className="dashboard-heading"><h1>Dashboard</h1><span className="dashboard-sample">SAMPLE</span>
            <span className="app-muted">No device connection</span></div>
        <nav className="dashboard-tabs" aria-label="Dashboard sections">
            {model.sections.map(item => <button type="button" key={item.key} aria-current={section === item.key ? 'page' : undefined}
                onClick={() => { setSection(item.key); setPage(0); }}>{item.title}</button>)}
        </nav>
        <div className="dashboard-status" aria-label="Vehicle state">
            {model.status.map(item => <span key={item.key}>{item.label}: <strong>{item.value}</strong></span>)}
        </div>
        <div className="dashboard-screen" ref={screen} aria-label={active.title}>
            {active.cards.slice(current * capacity, (current + 1) * capacity).map(item => <div className="dashboard-cell" key={item.key}
                style={{width: (100 / columns) + '%'}}>
                <div className={'dashboard-card dashboard-' + item.state} data-testid={'dashboard-' + item.key}>
                    <div className="dashboard-label">{item.label}</div>
                    <div className={'dashboard-value' + (item.value.length > 12 ? ' dashboard-text-value' : '') +
                        (item.value === 'Unavailable' ? ' dashboard-unavailable' : '')}>{item.value}</div>
                    <div className="dashboard-unit">{item.value === 'Unavailable' ? '' : item.unit}</div>
                </div>
            </div>)}
        </div>
        <nav className={'dashboard-controls' + (section === 'fuel' ? ' dashboard-with-delete' : '')} aria-label="Dashboard paging">
            <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous page</button>
            <span>{active.title} · {current + 1} / {pages}</span>
            <button type="button" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next page</button>
            <button type="button" onClick={() => { setSample(!sample); setPage(0); }}>{sample ? 'Clear sample' : 'Show sample'}</button>
            {section === 'fuel' && <button type="button" disabled title="Device commands are deferred">Delete tracker data</button>}
        </nav>
    </section>;
}
