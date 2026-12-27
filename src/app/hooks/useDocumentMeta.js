import { useEffect } from 'react';
import { pageMeta } from '../pageMeta';

// Busca (o crea) una etiqueta del <head> y le pone un atributo.
const setHeadTag = (selector, create, attribute, value) => {
    let element = document.head.querySelector(selector);
    if (!element) {
        element = create();
        document.head.appendChild(element);
    }
    element.setAttribute(attribute, value);
};

const metaTag = (attribute, name) => () => {
    const element = document.createElement('meta');
    element.setAttribute(attribute, name);
    return element;
};

const setMeta = (name, value) => setHeadTag(`meta[name="${name}"]`, metaTag('name', name), 'content', value);
const setProperty = (property, value) => setHeadTag(`meta[property="${property}"]`, metaTag('property', property), 'content', value);

// Título, descripción, dirección canónica y Open Graph de la página actual (ver pageMeta.js).
// `route` solo indica cuándo cambió la página; la dirección se lee de la URL.
const useDocumentMeta = (route) => {
    useEffect(() => {
        const meta = pageMeta(window.location.pathname, window.location.hash);
        document.title = meta.title;
        setMeta('description', meta.description);
        setMeta('robots', meta.indexable ? 'index, follow' : 'noindex, follow');
        setHeadTag('link[rel="canonical"]', () => {
            const link = document.createElement('link');
            link.setAttribute('rel', 'canonical');
            return link;
        }, 'href', meta.url);
        setProperty('og:title', meta.title);
        setProperty('og:description', meta.description);
        setProperty('og:url', meta.url);
    }, [route]);
};

export default useDocumentMeta;
