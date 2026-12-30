// Respuesta de un archivo de /assets o /data que no existe (vercel.json manda aquí esos pedidos). Vercel pone los
// encabezados de vercel.json también en los errores: sin esta función, el 404 saldría con el año de caché de /assets. El
// Cache-Control de una función manda sobre el de vercel.json.
export default function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(404).send('No existe');
}
