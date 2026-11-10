import {useLayoutEffect, useRef, useState} from 'react';
import Scroller from './Scroller';

// Shared building blocks for every page, styled by setup/styles.js (`st-` classes).
// They are module-level components, so inputs inside them keep focus across renders.

// [wide, root]: wide is true when the page root is at least 900 px wide (sidebar layout).
// Measured from the element, falling back to the window: the loader mounts detached.
export function useWide() {
    const root = useRef(null);
    const [wide, setWide] = useState(false);
    useLayoutEffect(() => {
        function measure() { setWide(((root.current && root.current.clientWidth) || window.innerWidth || 0) >= 900); }
        measure();
        const timer = setTimeout(measure, 0);
        window.addEventListener('resize', measure, false);
        return () => { clearTimeout(timer); window.removeEventListener('resize', measure, false); };
    }, []);
    return [wide, root];
}

// Full-screen page: top bar (back, actions, title, status), optional sidebar on wide
// screens and the main view in a Scroller with a tap rail.
export function Frame({root, wide, mods, label, title, status, kind, statusId, onBack, backDisabled, actions, nav, resetKey, children}) {
    return <section ref={root} className={'st' + (wide ? ' st-wide' : '') + (mods ? ' ' + mods : '')} aria-label={label}>
        <div className="st-bar">
            {onBack ? <button type="button" className="st-back" aria-label="Back" disabled={backDisabled} onClick={onBack} /> : null}
            {actions ? <span className="st-acts">{actions}</span> : null}
            <div className="st-head"><h1 className="st-title">{title}</h1>
                <div className={'st-sub' + (kind ? ' st-' + kind : '')} role="status" data-testid={statusId}>{status}</div></div>
        </div>
        {wide && nav ? <div className="st-side"><Scroller label="sections">{nav}</Scroller></div> : null}
        <div className="st-main"><Scroller label="content" resetKey={resetKey}>{children}</Scroller></div>
    </section>;
}

// Tappable list of sections or items with a title, optional badge and one-line summary.
export function Nav({items, active, grid, label, onOpen}) {
    return <nav className={'st-nav' + (grid ? ' st-grid' : '')} aria-label={label}>{items.map(item =>
        <button type="button" key={item.key} data-key={item.key} onClick={() => onOpen(item.key)}
            className={'st-item' + (active === item.key ? ' on' : '')} aria-current={active === item.key ? 'page' : undefined}>
            <span className="st-ititle">{item.title}{item.badge || null}</span>
            <span className="st-isum">{item.summary}</span>
        </button>)}</nav>;
}
export function Dot({children, kind}) {
    return <span className={'st-dot' + (kind ? ' ' + kind : '')}>{children}</span>;
}

// Setting row: label and help on the left, control on the right (stacked on phones).
export function Row({path, label, tip, bad, changed, stack, mods, onTap, children}) {
    return <div data-path={path} onClick={onTap} className={'st-row' + (changed ? ' st-changed' : '') + (onTap ? ' st-tap' : '') +
        (stack ? ' st-stack' : '') + (mods ? ' ' + mods : '')}>
        <div className="st-txt"><span className="st-lbl">{label}</span>
            {tip ? <span className={'st-tip' + (bad ? ' st-bad' : '')}>{tip}</span> : null}</div>
        <div className="st-ctl">{children}</div>
    </div>;
}

// A native reading: status ok, unread, unavailable, empty, invalid or error colours the text.
export function Value({id, status, children}) {
    return <span className={'st-val v-' + status} data-testid={id}>{children}</span>;
}

export function Switch({on, label, id, onToggle}) {
    return <button type="button" role="switch" id={id} aria-checked={on ? 'true' : 'false'} aria-label={label}
        className={'st-sw' + (on ? ' on' : '')} onClick={event => { event.stopPropagation(); onToggle(); }} />;
}

// Short option sets become inline segments; long ones open a full-view picker.
export const short = choices => choices.length <= 4 && choices.reduce((sum, choice) => sum + choice.label.length, 0) <= 40;
export function Segments({choices, value, onPick}) {
    return <span className={'st-seg st-seg' + choices.length}>{choices.map(choice => <button type="button" key={choice.value}
        className={choice.value === value ? 'on' : ''} aria-pressed={choice.value === value ? 'true' : 'false'}
        onClick={() => onPick(choice.value)}>{choice.label}</button>)}</span>;
}
export function Choice({label, choices, value, unknown, onPick, onOpen}) {
    if (short(choices)) { return <Segments choices={choices} value={value} onPick={onPick} />; }
    const current = choices.filter(choice => choice.value === value)[0];
    const text = current ? current.label : 'Unknown: ' + (unknown || value);
    return <button type="button" className="st-pick" aria-label={label + ': ' + text} onClick={onOpen}>{text}</button>;
}
// Full-view option grid for the picker overlay.
export function Options({choices, value, onPick}) {
    return <div className="st-opts">{choices.map(choice => <button type="button" key={choice.value}
        className={'st-opt' + (choice.value === value ? ' on' : '')} aria-pressed={choice.value === value ? 'true' : 'false'}
        onClick={() => onPick(choice.value)}>{choice.label}</button>)}</div>;
}

// −/+ stepper around a text input; `down`/`up` say whether each step is possible.
export function Stepper({id, label, text, down, up, numeric, onStep, onInput}) {
    return <span className="st-step">
        <button type="button" aria-label={'Decrease ' + label} disabled={!down} onClick={() => onStep(-1)}>-</button>
        <input type="text" id={id} aria-label={label} value={text} autoComplete="off" pattern={numeric ? '[0-9]*' : undefined} onInput={event => onInput(event.target.value)} />
        <button type="button" aria-label={'Increase ' + label} disabled={!up} onClick={() => onStep(1)}>+</button>
    </span>;
}

// Button row: [text, run, primary, disabled] entries; falsy entries are skipped.
export function Buttons({list}) {
    return <div className="st-btns">{list.filter(Boolean).map(item => <button type="button" key={item[0]}
        className={item[2] ? 'st-primary' : ''} disabled={!!item[3]} onClick={item[1]}>{item[0]}</button>)}</div>;
}
// The Live polling toggle of the top bar, shared by every page that polls.
export function LiveSwitch({on, onToggle}) {
    return <button type="button" role="switch" aria-checked={on ? 'true' : 'false'} aria-label="Live update"
        className={'st-live' + (on ? ' on' : '')} onClick={() => onToggle(!on)}>Live</button>;
}

// Icon-only Refresh of the top bar, next to the Live switch.
export function RefreshButton({disabled, onClick}) {
    return <button type="button" className="st-refresh" aria-label="Refresh" disabled={disabled} onClick={onClick}>
        <span className="st-i-refresh" aria-hidden="true" /></button>;
}

export function Chip({bad, onClick, children}) {
    return <button type="button" className={'st-chip' + (bad ? ' st-bad' : '')} onClick={onClick}>{children}</button>;
}
export function Button({primary, disabled, onClick, children}) {
    return <button type="button" className={primary ? 'st-primary' : ''} disabled={!!disabled} onClick={onClick}>{children}</button>;
}
