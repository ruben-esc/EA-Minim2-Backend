import mongoose, { Document, Schema } from 'mongoose';

import Logging from '../library/Logging';

// Roles que puede tener un usuario (sincronizados con Realm Roles de Keycloak).
// ADMIN gestiona usuarios, actividades y reportes.
// STORE_HOST organiza eventos de tienda organizados y con premios.
// USER puede consultar las actividades, inscribirse y crear actividades casuales.
export const USER_ROLES = ['USER', 'ADMIN', 'STORE_HOST'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const AUTH_PROVIDERS = ['keycloak'] as const;
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

export const STORE_HOST_STATUSES = ['none', 'pending', 'approved', 'rejected'] as const;
export type StoreHostStatus = (typeof STORE_HOST_STATUSES)[number];

// Subdocumento de ubicación habitual en estándar GeoJSON
export interface IUserLocation {
    type: 'Point';
    coordinates?: [number, number]; // [longitud, latitud]
    addressName: string;
}

export interface IUserPreferences {
    favoriteCategories: string[];
    location?: IUserLocation | null;
    radiusKm: number;
}

// Perfil de dominio del usuario en MongoDB (la identidad y credenciales viven en Keycloak).
export interface IUser {
    name: string;
    email: string;
    role: UserRole;
    authProvider?: AuthProvider;
    keycloakId?: string | null;
    avatarUrl?: string;
    bio?: string;
    storeHostStatus?: StoreHostStatus;
    storeRequestNote?: string | null;
    preferences?: IUserPreferences;
    friends?: mongoose.Types.ObjectId[];
    friendRequests?: mongoose.Types.ObjectId[];
    isBanned: boolean;

    // Estas fechas indican si la cuenta está archivada.
    deleted: boolean;
    deletedAt?: Date | null;
}

// El usuario con sesión que el middleware VerifyToken deja en req.user
export interface AuthUser {
    id: string;
    role: UserRole;
    keycloakId?: string;
}

// Esta interfaz junta los datos del usuario con las propiedades de un documento de MongoDB
export interface IUserModel extends IUser, Document {}

const UserPreferenceLocationSchema = new Schema<IUserLocation>(
    {
        type: { type: String, enum: ['Point'], default: 'Point', required: true },
        coordinates: {
            type: [Number],
            required: true,
            validate: {
                validator: (coords: number[]) =>
                    Array.isArray(coords) &&
                    coords.length === 2 &&
                    Number.isFinite(coords[0]) &&
                    Number.isFinite(coords[1]) &&
                    coords[0] >= -180 &&
                    coords[0] <= 180 &&
                    coords[1] >= -90 &&
                    coords[1] <= 90,
                message: 'Las coordenadas deben ser [longitud, latitud] dentro de [-180, 180] y [-90, 90]'
            }
        },
        addressName: { type: String, required: true, trim: true }
    },
    { _id: false }
);

const UserPreferencesSchema = new Schema<IUserPreferences>(
    {
        favoriteCategories: {
            type: [{ type: String, uppercase: true, trim: true }],
            default: []
        },
        location: {
            type: UserPreferenceLocationSchema,
            required: false,
            default: undefined
        },
        radiusKm: {
            type: Number,
            min: [1, 'El radio máximo debe ser de al menos 1 km'],
            default: 10
        }
    },
    { _id: false }
);

const UserSchema: Schema = new Schema(
    {
        // El nombre es el que se ve en la aplicacion (por ejemplo, en el chat)
        name: { type: String, required: true, trim: true },

        // El email es único entre cuentas activas y sirve también para vincular con Keycloak
        email: { type: String, required: true, lowercase: true, trim: true },

        // Proveedor de identidad e identificador único (sub) emitido por Keycloak
        authProvider: { type: String, enum: AUTH_PROVIDERS, default: 'keycloak' },
        keycloakId: { type: String, default: null },

        // Rol de aplicación sincronizado con los Realm Roles de Keycloak
        role: { type: String, enum: USER_ROLES, default: 'USER' },
        avatarUrl: { type: String, default: null },
        bio: { type: String, default: null },
        storeHostStatus: { type: String, enum: STORE_HOST_STATUSES, default: 'none' },
        storeRequestNote: { type: String, trim: true, default: null },
        preferences: {
            type: UserPreferencesSchema,
            required: false,
            default: () => ({ favoriteCategories: [], radiusKm: 10 })
        },
        friends: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
        friendRequests: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
        isBanned: { type: Boolean, default: false },

        // Estos campos permiten archivar la cuenta sin borrarla de la base de datos.
        deleted: { type: Boolean, default: false },
        deletedAt: { type: Date, default: null }
    },
    {
        // Mongoose crea automaticamente las fechas de creacion y actualizacion
        timestamps: true,

        // Quitamos el campo que usa Mongoose para controlar las versiones
        versionKey: false
    }
);

// Este índice permite repetir un correo o keycloakId cuando la cuenta anterior está archivada.
UserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { deleted: false } });
UserSchema.index({ keycloakId: 1 }, { unique: true, partialFilterExpression: { deleted: false, keycloakId: { $type: 'string' } } });

// Este hook se ejecuta despues de guardar correctamente el usuario
UserSchema.post('save', function (user) {
    Logging.info(`User profile saved: ${user.email}`);
});

export default mongoose.model<IUserModel>('User', UserSchema);
