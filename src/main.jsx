import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App.jsx';
import { recargarSiFaltaCodigo } from './app/recargaPorCodigo';
import LimiteDeError from './shared/components/LimiteDeError';
import './styles/global.css';

recargarSiFaltaCodigo();

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <LimiteDeError>
            <App />
        </LimiteDeError>
    </React.StrictMode>
);
