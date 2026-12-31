// Textos de cada paso: la idea, la pregunta y su respuesta. La respuesta recibe los datos cuando depende de ellos, para que
// no quede vieja si un dato nuevo cambia el resultado.
import { residuosLimpios } from './laboratorioView';

const COLAB = 'https://colab.research.google.com/github/jcabezasb/Chileconomics/blob/main/cuadernos';

const siguenSucios = (datos) => {
    const { pasan, total } = residuosLimpios(datos);
    if (pasan) return `Mira primero sus residuos. Hoy ${pasan} de los ${total} modelos los dejan limpios: conviene elegir entre esos.`;
    return `Con cuidado. Es el de mejor equilibrio entre ajuste y tamaño de esta grilla, pero sus residuos aún tienen
        autocorrelación: queda información sin usar. Ninguno de los ${total} modelos los deja limpios, porque lo que falta está
        más lejos: la inflación anual suma 12 meses, y cada mes nuevo reemplaza al de hace un año. Con p y q de hasta 6 no se
        alcanza ese rezago 12.`;
};

export const LECCIONES = {
    mirar: {
        nombre: 'Mirar',
        titulo: 'Antes de modelar, mira la serie',
        idea: `Un modelo de series de tiempo usa el pasado para explicar el presente. Antes de elegir uno hay que saber cuánta
            memoria tiene la serie, si vuelve a un promedio y si se repite cada año. Compara la inflación anual con la mensual:
            salen del mismo IPC y se comportan muy distinto.`,
        pregunta: '¿Por qué la autocorrelación de la inflación anual baja tan lento?',
        respuesta: () => `Porque la inflación anual de dos meses seguidos comparte 11 de los 12 meses que suma. Gran parte de esa
            memoria la crea la forma de calcularla, no la economía. En la mensual, que no comparte meses, la autocorrelación es
            mucho menor.`,
        cuaderno: `${COLAB}/01-mirar.ipynb`
    },
    elegir: {
        nombre: 'Elegir',
        titulo: 'Elige los rezagos y revisa lo que sobra',
        idea: `Un ARIMA explica la inflación de este mes con la de los p meses anteriores y con las q sorpresas anteriores. En
            teoría, más rezagos nunca ajustan peor el pasado, y por eso el AIC y el BIC castigan cada parámetro extra: el menor
            gana. Pero un buen modelo además deja residuos sin memoria. Mueve p y q, y mira las tres cosas.`,
        nota: `En los modelos grandes el cálculo a veces se detiene en una solución buena, pero no la mejor. Por eso el AIC puede
            subir más de lo esperado al agregar un rezago.`,
        pregunta: '¿Le creerías al modelo de menor AIC?',
        respuesta: siguenSucios,
        cuaderno: `${COLAB}/02-elegir.ipynb`
    }
};
