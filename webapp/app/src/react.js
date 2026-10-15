// The small React surface this app uses, from Preact core. Webpack aliases `react` and
// `react-dom` here instead of preact/compat, which saves about 9 KB of the 128 KiB budget.
// Without compat, onChange is the native change event: use onInput for text fields.
export {useState, useEffect, useLayoutEffect, useRef} from 'preact/hooks';
export {render} from 'preact';
export default {};
