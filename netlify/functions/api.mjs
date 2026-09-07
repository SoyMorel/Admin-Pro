// netlify/functions/api.mjs
//
// Envuelve la MISMA app de Express que server.js exporta, usando
// serverless-http para que Netlify pueda correrla como función — no hay
// ninguna lógica de rutas acá, todo sigue viviendo en server.js. Este
// archivo es solo el adaptador que le permite a Netlify ejecutarla.
// El redirect /api/* -> esta función vive en netlify.toml.

// basePath: netlify.toml redirige /api/* a
// /.netlify/functions/api/api/:splat (con "/api" repetido a propósito,
// ver el comentario en netlify.toml) — serverless-http le saca ese
// prefijo antes de pasarle el pedido a Express, así Express termina
// viendo exactamente "/api/login", "/api/businesses", etc., lo mismo
// que ve cuando corre local con "node server.js". Sin este basePath,
// Express recibiría la ruta con el prefijo de la función todavía pegado
// y ninguna ruta matchearía.
import serverless from "serverless-http";
import app from "../../server.js";

export const handler = serverless(app, { basePath: "/.netlify/functions/api" });
