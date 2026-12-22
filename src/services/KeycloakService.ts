import jwt, { type JwtHeader, type JwtPayload, type SigningKeyCallback } from 'jsonwebtoken';
import jwksRsa from 'jwks-rsa';
import { config } from '../config/config';
import User, { type IUserModel, type UserRole } from '../models/User';

export interface KeycloakTokenPayload extends JwtPayload {
    sub: string;
    email?: string;
    preferred_username?: string;
    name?: string;
    given_name?: string;
    family_name?: string;
    picture?: string;
    realm_access?: {
        roles?: string[];
    };
}

const jwksClient = jwksRsa({
    jwksUri: config.keycloak.jwksUri,
    cache: true,
    cacheMaxEntries: 10,
    cacheMaxAge: 10 * 60 * 1000,
    rateLimit: true,
    jwksRequestsPerMinute: 10
});

const getSigningKey = (header: JwtHeader, callback: SigningKeyCallback) => {
    if (!header.kid) {
        callback(new Error('El token no incluye identificador de clave (kid)'));
        return;
    }

    jwksClient.getSigningKey(header.kid, (err, key) => {
        if (err) {
            callback(err);
            return;
        }
        const signingKey = key?.getPublicKey();
        if (!signingKey) {
            callback(new Error('No se pudo obtener la clave pública de Keycloak'));
            return;
        }
        callback(null, signingKey);
    });
};

const createHttpError = (status: number, message: string) => {
    const error = new Error(message) as Error & { status?: number };
    error.status = status;
    return error;
};

// Determina el rol de la aplicación a partir de los Realm Roles presentes en el JWT de Keycloak.
export const extractRoleFromToken = (payload: KeycloakTokenPayload): UserRole => {
    const roles = payload.realm_access?.roles ?? [];
    if (roles.includes('ADMIN')) return 'ADMIN';
    if (roles.includes('STORE_HOST')) return 'STORE_HOST';
    return 'USER';
};

// Verifica firma RS256, emisor (iss) y caducidad (exp) del access token emitido por Keycloak.
export const verifyKeycloakToken = (token: string): Promise<KeycloakTokenPayload> => {
    return new Promise((resolve, reject) => {
        jwt.verify(
            token,
            getSigningKey,
            {
                algorithms: ['RS256'],
                issuer: config.keycloak.issuer
            },
            (err, decoded) => {
                if (err) {
                    reject(err);
                    return;
                }
                if (!decoded || typeof decoded === 'string' || !decoded.sub) {
                    const invalidError = new Error('Token no válido');
                    invalidError.name = 'JsonWebTokenError';
                    reject(invalidError);
                    return;
                }
                resolve(decoded as KeycloakTokenPayload);
            }
        );
    });
};

const buildDisplayName = (payload: KeycloakTokenPayload, fallbackEmail: string): string => {
    if (payload.name?.trim()) return payload.name.trim();
    const fullName = [payload.given_name, payload.family_name].filter(Boolean).join(' ').trim();
    if (fullName) return fullName;
    if (payload.preferred_username?.trim()) return payload.preferred_username.trim();
    return fallbackEmail.split('@')[0] || 'Usuario';
};

// Valida el token de Keycloak y resuelve (o crea por JIT provisioning) el perfil de usuario en MongoDB.
export const resolveUserFromToken = async (token: string): Promise<IUserModel> => {
    const payload = await verifyKeycloakToken(token);
    const keycloakId = payload.sub;
    const email = (payload.email || payload.preferred_username || `${keycloakId}@keycloak.local`).toLowerCase().trim();
    const role = extractRoleFromToken(payload);
    const displayName = buildDisplayName(payload, email);

    let user = await User.findOne({
        deleted: false,
        $or: [{ keycloakId }, { email }]
    });

    if (user) {
        if (user.isBanned) {
            throw createHttpError(403, 'Tu cuenta está suspendida.');
        }

        let modified = false;
        if (user.keycloakId !== keycloakId) {
            user.keycloakId = keycloakId;
            modified = true;
        }
        if (user.authProvider !== 'keycloak') {
            user.authProvider = 'keycloak';
            modified = true;
        }
        if (user.role !== role) {
            user.role = role;
            modified = true;
        }
        if (!user.avatarUrl && payload.picture) {
            user.avatarUrl = payload.picture;
            modified = true;
        }
        if (modified) {
            await user.save();
        }
        return user;
    }

    // Si existía una cuenta archivada con este mismo keycloakId, bloqueamos el acceso.
    const archivedUser = await User.findOne({ keycloakId, deleted: true }).select('_id').lean();
    if (archivedUser) {
        throw createHttpError(403, 'Tu cuenta está desactivada.');
    }

    user = new User({
        name: displayName,
        email,
        keycloakId,
        authProvider: 'keycloak',
        role,
        avatarUrl: payload.picture ?? undefined
    });
    await user.save();

    return user;
};

export default {
    verifyKeycloakToken,
    extractRoleFromToken,
    resolveUserFromToken
};
