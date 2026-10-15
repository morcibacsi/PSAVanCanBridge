import React, {useLayoutEffect, useRef, useState} from 'react';

// Tap-controlled viewport paging. No swipe, draggable scrollbar or wheel is needed.
export default function TapPanel({children, label = 'Page', compact = false}) {
    const root = useRef(null);
    const body = useRef(null);
    const [paging, setPaging] = useState({needed: false, up: false, down: false});
    const pageName = label === 'Page' ? 'page' : label + ' page';
    function measure() {
        if (!root.current || !body.current) { return; }
        const viewport = body.current;
        const needed = viewport.scrollHeight > root.current.clientHeight + 1;
        const up = viewport.scrollTop > 0;
        const down = viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 1;
        setPaging(current => current.needed === needed && current.up === up && current.down === down ? current :
            {needed, up, down});
    }
    useLayoutEffect(measure);
    useLayoutEffect(() => {
        window.addEventListener('resize', measure, false);
        return () => window.removeEventListener('resize', measure, false);
    }, []);
    function move(direction) {
        const viewport = body.current;
        // Keep a complete touch target (or text line) visible across page boundaries.
        const distance = Math.max(1, viewport.clientHeight - (compact ? 24 : 48));
        viewport.scrollTop = Math.max(0, Math.min(viewport.scrollHeight - viewport.clientHeight,
            viewport.scrollTop + direction * distance));
        measure();
    }
    return <div ref={root} className={'tap-panel' + (compact ? ' tap-compact' : '') + (paging.needed ? ' tap-paged' : '')}>
        <div className="tap-body" ref={body} onScroll={measure}>{children}</div>
        {paging.needed && <nav className="tap-controls" aria-label={label + ' paging'}>
            <button type="button" disabled={!paging.up} aria-label={'Previous ' + pageName}
                onClick={() => move(-1)}>{compact ? 'Up' : 'Page up'}</button>
            <button type="button" disabled={!paging.down} aria-label={'Next ' + pageName}
                onClick={() => move(1)}>{compact ? 'Down' : 'Page down'}</button>
        </nav>}
    </div>;
}
