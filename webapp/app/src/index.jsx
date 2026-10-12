import React from 'react';
import {render} from 'react-dom';
import App from './App';
import {createPlatform} from './platform';
import css from './styles';

// One application entry point called by the transport-only bootloader.
export function mount(container, boot) {
    const platform = createPlatform(boot);
    function dispose() {
        platform.dispose();
        render(null, container);
    }
    try {
        render(<div className="nac-app"><style type="text/css">{css}</style><App platform={platform} /></div>, container);
    } catch (error) {
        dispose();
        throw error;
    }
    return dispose;
}
