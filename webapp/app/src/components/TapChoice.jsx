import React from 'react';

// Native select remains available; buttons make every option reachable by taps.
export default function TapChoice({id, label, options, value, onChange, disabled}) {
    const index = options.map(option => String(option.value)).indexOf(String(value));
    function move(direction) {
        onChange(options[(index + direction + options.length) % options.length].value);
    }
    return <span className="tap-choice">
        <button type="button" disabled={disabled || !options.length} aria-label={'Previous ' + label}
            onClick={() => move(-1)}>&lt;</button>
        <select id={id} aria-label={label} value={value} disabled={disabled || !options.length}
            onChange={event => {
                const option = options.filter(item => String(item.value) === event.target.value)[0];
                if (option) { onChange(option.value); }
            }}>
            {index === -1 && <option value={value}>Unknown: {String(value)}</option>}
            {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <button type="button" disabled={disabled || !options.length} aria-label={'Next ' + label}
            onClick={() => move(1)}>&gt;</button>
    </span>;
}
