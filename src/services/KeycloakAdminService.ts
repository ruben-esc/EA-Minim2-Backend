import { config } from '../config/config';
import Logging from '../library/Logging';
import { USER_ROLES, type UserRole } from '../models/User';

interface TokenCache {
    accessToken: string;
    expiresAt: number;
}

interface KeycloakRoleRepresentation {
    id: string;
    name: string;
}

interface KeycloakUserRepresentation {
    id: string;
    username?: string;
    email?: string;
    firstName?: string;
    lastName?: string;
    enabled?: boolean;
}

let adminTokenCache: TokenCache | null = null;

const realmBaseUrl = () => `${config.keycloak.url}/admin/realms/${config.keycloak.realm}`;
const tokenEndpointUrl = () => `${config.keycloak.url}/realms/${config.keycloak.realm}/protocol/openid-connect/token`;

const splitName = (fullName: string): { firstName: string; lastName: string } => {
    const parts = fullName.trim().split(/\s+/);
    const firstName = parts[0] || fullName.trim();
    const lastName = parts.slice(1).join(' ');
    return { firstName, lastName };
};

const getAdminAccessToken = async (): Promise<string> => {
    const now = Date.now();
    if (adminTokenCache && adminTokenCache.expiresAt > now + 10_000) {
        return adminTokenCache.accessToken;
    }

    const body = new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: config.keycloak.clientId,
        client_secret: config.keycloak.clientSecret
    });

    const response = await fetch(tokenEndpointUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
    });

    if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new Error(`No se pudo obtener token de administración de Keycloak (${response.status}): ${text}`);
    }

    const data = (await response.json()) as { access_token: string; expires_in?: number };
    adminTokenCache = {
        accessToken: data.access_token,
        expiresAt: now + (data.expires_in ?? 60) * 1000
    };
    return data.access_token;
};

const adminFetch = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const token = await getAdminAccessToken();
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    return fetch(`${realmBaseUrl()}${path}`, {
        ...init,
        headers
    });
};

// Localiza el ID de usuario en Keycloak a partir de keycloakId o email exacto.
export const findKeycloakUserId = async (user: { keycloakId?: string | null; email: string }): Promise<string | null> => {
    if (user.keycloakId) {
        return user.keycloakId;
    }

    const response = await adminFetch(`/users?email=${encodeURIComponent(user.email.toLowerCase())}&exact=true`);
    if (!response.ok) {
        return null;
    }

    const users = (await response.json()) as KeycloakUserRepresentation[];
    return users[0]?.id ?? null;
};

// Sincroniza el rol de Realm en Keycloak (quita los otros roles de aplicación y asigna el nuevo).
export const syncKeycloakUserRole = async (user: { keycloakId?: string | null; email: string }, newRole: UserRole): Promise<string | null> => {
    try {
        const keycloakId = await findKeycloakUserId(user);
        if (!keycloakId) {
            Logging.warning(`Keycloak sync: usuario ${user.email} no encontrado en Keycloak al sincronizar rol ${newRole}`);
            return null;
        }

        const rolesResponse = await adminFetch('/roles');
        if (!rolesResponse.ok) {
            throw new Error(`Error leyendo roles de Keycloak (${rolesResponse.status})`);
        }
        const realmRoles = (await rolesResponse.json()) as KeycloakRoleRepresentation[];

        const appRoles = realmRoles.filter((role) => (USER_ROLES as readonly string[]).includes(role.name));
        const rolesToRemove = appRoles.filter((role) => role.name !== newRole);
        const roleToAdd = appRoles.find((role) => role.name === newRole);

        if (rolesToRemove.length > 0) {
            await adminFetch(`/users/${keycloakId}/role-mappings/realm`, {
                method: 'DELETE',
                body: JSON.stringify(rolesToRemove)
            });
        }

        if (roleToAdd) {
            const assignRes = await adminFetch(`/users/${keycloakId}/role-mappings/realm`, {
                method: 'POST',
                body: JSON.stringify([roleToAdd])
            });
            if (!assignRes.ok) {
                throw new Error(`Error asignando rol ${newRole} en Keycloak (${assignRes.status})`);
            }
        }

        return keycloakId;
    } catch (error) {
        Logging.error(error);
        return null;
    }
};

// Habilita o deshabilita un usuario en Keycloak y revoca sus sesiones activas al deshabilitarlo.
export const syncKeycloakUserStatus = async (user: { keycloakId?: string | null; email: string }, enabled: boolean): Promise<string | null> => {
    try {
        const keycloakId = await findKeycloakUserId(user);
        if (!keycloakId) {
            Logging.warning(`Keycloak sync: usuario ${user.email} no encontrado en Keycloak al actualizar estado enabled=${enabled}`);
            return null;
        }

        const updateRes = await adminFetch(`/users/${keycloakId}`, {
            method: 'PUT',
            body: JSON.stringify({ enabled })
        });
        if (!updateRes.ok) {
            throw new Error(`Error actualizando estado en Keycloak (${updateRes.status})`);
        }

        if (!enabled) {
            await adminFetch(`/users/${keycloakId}/logout`, { method: 'POST' });
        }

        return keycloakId;
    } catch (error) {
        Logging.error(error);
        return null;
    }
};

// Crea un usuario en Keycloak desde el Backoffice, establece su contraseña inicial y le asigna su rol.
export const createKeycloakUser = async (input: {
    name: string;
    email: string;
    password?: string;
    role: UserRole;
    isBanned?: boolean;
}): Promise<string | null> => {
    try {
        const { firstName, lastName } = splitName(input.name);
        const email = input.email.toLowerCase().trim();

        const createRes = await adminFetch('/users', {
            method: 'POST',
            body: JSON.stringify({
                username: email,
                email,
                firstName,
                lastName,
                enabled: !input.isBanned,
                emailVerified: true,
                ...(input.password
                    ? {
                          credentials: [
                              {
                                  type: 'password',
                                  value: input.password,
                                  temporary: false
                              }
                          ]
                      }
                    : {})
            })
        });

        if (createRes.status === 409) {
            const existingId = await findKeycloakUserId({ email });
            if (existingId) {
                await syncKeycloakUserRole({ keycloakId: existingId, email }, input.role);
                return existingId;
            }
            return null;
        }

        if (!createRes.ok) {
            const text = await createRes.text().catch(() => '');
            throw new Error(`Error creando usuario en Keycloak (${createRes.status}): ${text}`);
        }

        const location = createRes.headers.get('location') || '';
        const createdId = location.split('/').pop() || (await findKeycloakUserId({ email }));

        if (createdId) {
            await syncKeycloakUserRole({ keycloakId: createdId, email }, input.role);
        }

        return createdId;
    } catch (error) {
        Logging.error(error);
        return null;
    }
};

// Sincroniza cambios de perfil, contraseña, rol y baneo editados desde el Backoffice.
export const updateKeycloakUser = async (
    user: { keycloakId?: string | null; email: string; name: string; isBanned: boolean; deleted: boolean },
    updates: { name?: string; email?: string; password?: string; role?: UserRole; isBanned?: boolean }
): Promise<string | null> => {
    try {
        const keycloakId = await findKeycloakUserId(user);
        if (!keycloakId) {
            Logging.warning(`Keycloak sync: usuario ${user.email} no encontrado en Keycloak al actualizar`);
            return null;
        }

        const profilePayload: Record<string, unknown> = {};
        if (updates.name) {
            const { firstName, lastName } = splitName(updates.name);
            profilePayload.firstName = firstName;
            profilePayload.lastName = lastName;
        }
        if (updates.email) {
            profilePayload.email = updates.email.toLowerCase().trim();
        }
        if (updates.isBanned !== undefined) {
            profilePayload.enabled = !updates.isBanned && !user.deleted;
        }

        if (Object.keys(profilePayload).length > 0) {
            await adminFetch(`/users/${keycloakId}`, {
                method: 'PUT',
                body: JSON.stringify(profilePayload)
            });
        }

        if (updates.password) {
            await adminFetch(`/users/${keycloakId}/reset-password`, {
                method: 'PUT',
                body: JSON.stringify({
                    type: 'password',
                    value: updates.password,
                    temporary: false
                })
            });
        }

        if (updates.role) {
            await syncKeycloakUserRole({ keycloakId, email: user.email }, updates.role);
        }

        if (updates.isBanned === true) {
            await adminFetch(`/users/${keycloakId}/logout`, { method: 'POST' });
        }

        return keycloakId;
    } catch (error) {
        Logging.error(error);
        return null;
    }
};

// Elimina definitivamente un usuario de Keycloak (hard-delete desde Backoffice).
export const deleteKeycloakUser = async (user: { keycloakId?: string | null; email: string }): Promise<void> => {
    try {
        const keycloakId = await findKeycloakUserId(user);
        if (!keycloakId) return;

        const res = await adminFetch(`/users/${keycloakId}`, { method: 'DELETE' });
        if (!res.ok && res.status !== 404) {
            throw new Error(`Error eliminando usuario en Keycloak (${res.status})`);
        }
    } catch (error) {
        Logging.error(error);
    }
};

export default {
    findKeycloakUserId,
    syncKeycloakUserRole,
    syncKeycloakUserStatus,
    createKeycloakUser,
    updateKeycloakUser,
    deleteKeycloakUser
};
