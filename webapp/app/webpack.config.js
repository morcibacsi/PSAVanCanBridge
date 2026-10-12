'use strict';

var path = require('path');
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
            'react$': 'preact/compat',
            'react-dom$': 'preact/compat',
            'react/jsx-runtime$': 'preact/jsx-runtime'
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
                        ['@babel/preset-env', {targets: {ie: '9'}, modules: false, useBuiltIns: false}],
                        ['@babel/preset-react', {runtime: 'classic'}]
                    ]
                }
            }
        }]
    },
    optimization: {
        splitChunks: false,
        runtimeChunk: false,
        minimizer: [new TerserPlugin({terserOptions: {ecma: 5, format: {ascii_only: true}}})]
    },
    performance: {hints: false}
};
