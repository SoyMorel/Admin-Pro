// api/[...path].js
//
// Vercel: cualquier archivo bajo /api con nombre entre corchetes (así,
// literal) matchea CUALQUIER ruta que empiece con /api/ — esta única
// función atiende /api/login, /api/businesses, /api/admin/users, etc.
//
// A diferencia de Netlify, acá no hace falta envolver la app con
// serverless-http ni recortarle el prefijo a la ruta: Vercel invoca esta
// función con la misma firma (req, res) que ya usa Express, y le pasa la
// ruta original completa tal cual (/api/login sigue siendo /api/login) —
// exportar la app de server.js directo alcanza.
import app from "../server.js";

export default app;
