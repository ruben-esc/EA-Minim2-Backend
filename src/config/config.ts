import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const MONGO_URL = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/Proyecto';

const CORS_ORIGINS = (process.env.CORS_ORIGIN || 'http://localhost:4200,http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);

const SERVER_PORT = process.env.SERVER_PORT ? Number(process.env.SERVER_PORT) : 1337;

// Configuración de Keycloak (OIDC / JWKS + Admin REST API)
// TODO(prod): sustituir la URL local por la URL pública de Keycloak en producción
const KEYCLOAK_URL = (process.env.KEYCLOAK_URL || 'http://localhost:8080').replace(/\/$/, '');
const KEYCLOAK_REALM = process.env.KEYCLOAK_REALM || 'proyecto-ea';
const KEYCLOAK_ISSUER = (process.env.KEYCLOAK_ISSUER || `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}`).replace(/\/$/, '');
const KEYCLOAK_JWKS_URI = `${KEYCLOAK_URL}/realms/${KEYCLOAK_REALM}/protocol/openid-connect/certs`;
const KEYCLOAK_CLIENT_ID = process.env.KEYCLOAK_CLIENT_ID || 'ea-backend';
const KEYCLOAK_CLIENT_SECRET = process.env.KEYCLOAK_CLIENT_SECRET || 'ea-backend-secret-dev';

export const config = {
    mongo: {
        url: MONGO_URL
    },
    server: {
        port: SERVER_PORT
    },
    cors: {
        origin: CORS_ORIGINS
    },
    keycloak: {
        url: KEYCLOAK_URL,
        realm: KEYCLOAK_REALM,
        issuer: KEYCLOAK_ISSUER,
        jwksUri: KEYCLOAK_JWKS_URI,
        clientId: KEYCLOAK_CLIENT_ID,
        clientSecret: KEYCLOAK_CLIENT_SECRET
    }
};
