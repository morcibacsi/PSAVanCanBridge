import {useLayoutEffect, useState} from 'react';

// True when the page root is at least `min` pixels wide (sidebar layout). Measured from the
// element itself, falling back to the window: the loader mounts into a detached container.
export default function useWide(root, min = 900) {
    const [wide, setWide] = useState(false);
    useLayoutEffect(() => {
        function measure() {
            const width = (root.current && root.current.clientWidth) || window.innerWidth || 0;
            setWide(width >= min);
        }
        measure();
        const timer = setTimeout(measure, 0);
        window.addEventListener('resize', measure, false);
        return () => { clearTimeout(timer); window.removeEventListener('resize', measure, false); };
    }, []);
    return wide;
}
