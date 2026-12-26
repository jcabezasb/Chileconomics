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

// Descarga un texto como archivo CSV (separador ';' y coma decimal, como abre Excel en español).
export const downloadCsv = (content, filename = 'datos.csv') => {
    if (content) downloadFile(content, filename, 'text/csv;charset=utf-8;');
};
