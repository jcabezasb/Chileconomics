import { aCsv } from './csv';

// Descarga un contenido (texto o bytes) como archivo.
export const downloadFile = (content, filename, type = 'application/octet-stream') => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

// Descarga una tabla { columnas, filas } como archivo CSV.
export const downloadCsv = (tabla, filename = 'datos.csv') => {
    if (tabla) downloadFile(aCsv(tabla), filename, 'text/csv;charset=utf-8;');
};
