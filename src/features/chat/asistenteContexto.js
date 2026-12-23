import { createContext, useContext } from 'react';

// Un solo chat para todo el sitio (ver ChatProvider.jsx). Fuera del proveedor devuelve un chat inactivo.
export const ChatContext = createContext(null);

const INACTIVO = { activo: false, abrir: () => {}, cerrar: () => {}, abierto: false };
export const useAsistente = () => useContext(ChatContext) || INACTIVO;

// Atajo según el sistema: ⌘K en Mac, Ctrl K en el resto.
export const ATAJO = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘K' : 'Ctrl K';

export const EJEMPLOS = [
    '¿Cómo ha sido la inflación en los últimos 15 años?',
    '¿Por qué está subiendo la inflación?',
    '¿Cuánto ha subido el dólar este año?',
    '¿Qué región tiene el mayor PIB per cápita?',
    '¿Cómo está el semáforo de la economía?'
];
