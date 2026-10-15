import React, {useLayoutEffect, useRef, useState} from 'react';

// Native scrolling for desktop and phones, plus a tall up/down tap rail for screens
// without swipe scrolling (NAC). The rail appears only when the content overflows.
export default function Scroller({children, label, resetKey}) {
    const body = useRef(null);
    const [edges, setEdges] = useState({up: false, down: false});
    function measure() {
        const el = body.current;
        if (!el) { return; }
        const up = el.scrollTop > 0;
        const down = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
        setEdges(current => current.up === up && current.down === down ? current : {up, down});
    }
    useLayoutEffect(measure);
    useLayoutEffect(() => {
        if (body.current) { body.current.scrollTop = 0; }
        measure();
    }, [resetKey]);
    useLayoutEffect(() => {
        window.addEventListener('resize', measure, false);
        return () => window.removeEventListener('resize', measure, false);
    }, []);
    function move(direction) {
        const el = body.current;
        // Keep the last visible row on screen so the reader does not lose their place.
        const step = Math.max(40, el.clientHeight - 56);
        el.scrollTop = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + direction * step));
        measure();
    }
    const paged = edges.up || edges.down;
    return <div className={'sc' + (paged ? ' sc-paged' : '')}>
        <div className="sc-body" ref={body} onScroll={measure}>{children}</div>
        {paged && <div className="sc-rail">
            <button type="button" className="sc-up" aria-label={'Scroll ' + label + ' up'} disabled={!edges.up}
                onClick={() => move(-1)} />
            <button type="button" className="sc-down" aria-label={'Scroll ' + label + ' down'} disabled={!edges.down}
                onClick={() => move(1)} />
        </div>}
    </div>;
}
