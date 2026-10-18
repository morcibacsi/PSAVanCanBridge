'use strict';

var path = require('path');
var webpack = require('webpack');
var TerserPlugin = require('terser-webpack-plugin');

module.exports = {
    mode: 'production',
    target: ['web', 'es5'],
    entry: path.join(__dirname, 'src/index.jsx'),
    devtool: false,
    output: {
        path: path.join(__dirname, 'dist'),
        filename: 'app.js',
        library: {name: 'NacApplication', type: 'var'},
        iife: true,
        environment: {
            arrowFunction: false,
            const: false,
            destructuring: false,
            dynamicImport: false,
            forOf: false,
            module: false
        }
    },
    resolve: {
        extensions: ['.js', '.jsx'],
        alias: {
            // Hooks and render from Preact core (src/react.js), not preact/compat.
            'react$': path.join(__dirname, 'src/react.js'),
            'react-dom$': path.join(__dirname, 'src/react.js')
        }
    },
    module: {
        rules: [{
            test: /\.[cm]?jsx?$/,
            // Compile dependencies as well as our source, not only the JSX.
            use: {
                loader: 'babel-loader',
                options: {
                    babelrc: false,
                    configFile: false,
                    presets: [
                        // loose: array destructuring/spread assume real arrays (hook tuples, regex results), which
                        // avoids Symbol.iterator helpers and saves ~12 KB. Do not spread Sets, strings or NodeLists.
                        ['@babel/preset-env', {targets: {ie: '9'}, modules: false, useBuiltIns: false, loose: true}],
                        // h() instead of React.createElement() keeps the bundle small (one WebSocket transfer).
                        ['@babel/preset-react', {runtime: 'classic', pragma: 'h', pragmaFrag: 'Fragment'}]
                    ]
                }
            }
        }]
    },
    plugins: [new webpack.ProvidePlugin({h: ['preact', 'h'], Fragment: ['preact', 'Fragment']})],
    optimization: {
        splitChunks: false,
        runtimeChunk: false,
        minimizer: [new TerserPlugin({terserOptions: {ecma: 5, compress: {passes: 3}, format: {ascii_only: true}}})]
    },
    performance: {hints: false}
};
