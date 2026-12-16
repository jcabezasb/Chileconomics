import { useState } from 'react';
import { Geography } from 'react-simple-maps';

// Una región del mapa con estilos por estado: `style` = { default, hover, pressed }.
// react-simple-maps 5 dejó de hacer esto (ahora `style` va directo al <path>), así que se repite aquí
// la misma lógica que tenía la versión 3: "hover" con el mouse encima o con foco del teclado, y
// "pressed" mientras se mantiene el clic.
const MapRegion = ({ style, onMouseEnter, ...props }) => {
    const [isPressed, setPressed] = useState(false);
    const [isFocused, setFocus] = useState(false);
    const state = isPressed ? 'pressed' : isFocused ? 'hover' : 'default';

    return (
        <Geography
            {...props}
            style={style[state]}
            onMouseEnter={(event) => {
                setFocus(true);
                if (onMouseEnter) onMouseEnter(event);
            }}
            onMouseLeave={() => {
                setFocus(false);
                setPressed(false);
            }}
            onFocus={() => setFocus(true)}
            onBlur={() => {
                setFocus(false);
                setPressed(false);
            }}
            onMouseDown={() => setPressed(true)}
            onMouseUp={() => setPressed(false)}
        />
    );
};

export default MapRegion;
