import User, { IUser, IUserLocation, IUserPreferences, StoreHostStatus, UserRole } from '../models/User';
import Logging from '../library/Logging';
import { emitToUser } from './ChatService';
import NotificationService from './NotificationService';
import KeycloakAdminService from './KeycloakAdminService';

export interface IUserSummary {
    _id: string;
    name: string;
    email: string;
    role: UserRole;
    storeHostStatus?: StoreHostStatus;
    storeRequestNote?: string | null;
    avatarUrl?: string;
    isBanned: boolean;
    deleted: boolean;
    deletedAt?: Date | null;
}

export interface IUserProfile {
    _id: string;
    name: string;
    email: string;
    role: UserRole;
    storeHostStatus?: StoreHostStatus;
    storeRequestNote?: string | null;
    avatarUrl?: string;
    bio?: string;
    preferences?: IUserPreferences;
    isBanned: boolean;
    deleted: boolean;
    deletedAt?: Date | null;
}

const DEFAULT_RADIUS_KM = 10;

const normalizeCategories = (categories?: string[]): string[] => {
    if (!Array.isArray(categories)) return [];
    return Array.from(new Set(categories.map((cat) => String(cat).trim().toUpperCase()).filter((cat) => cat.length > 0)));
};

const normalizePreferences = (preferences?: IUserPreferences | null): IUserPreferences => {
    const favoriteCategories = normalizeCategories(preferences?.favoriteCategories);
    const radiusKm = typeof preferences?.radiusKm === 'number' && Number.isFinite(preferences.radiusKm) && preferences.radiusKm >= 1 ? preferences.radiusKm : DEFAULT_RADIUS_KM;

    const loc = preferences?.location;
    const hasValidLocation =
        Boolean(loc?.addressName?.trim()) && Array.isArray(loc?.coordinates) && loc.coordinates.length === 2 && Number.isFinite(loc.coordinates[0]) && Number.isFinite(loc.coordinates[1]);

    if (!hasValidLocation || !loc?.coordinates) {
        return { favoriteCategories, radiusKm };
    }

    const location: IUserLocation = {
        type: 'Point',
        coordinates: [Number(loc.coordinates[0]), Number(loc.coordinates[1])],
        addressName: loc.addressName.trim()
    };

    return { favoriteCategories, location, radiusKm };
};

export type FriendRequestStatus = 'none' | 'sent' | 'received' | 'friends';

export interface IChatUser {
    _id: string;
    name: string;
    avatarUrl?: string;
    bio?: string;
    isFriend?: boolean;
    requestStatus?: FriendRequestStatus;
}

export interface UserQueryParams {
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    search?: string;
    role?: UserRole;
    storeHostStatus?: StoreHostStatus;
    isBanned?: boolean;
    showDeleted?: boolean;
    userRole?: string;
}

// Alta de usuario desde el Backoffice: crea también la identidad en Keycloak.
export const createUser = async (data: IUser & { password?: string }) => {
    const { password, ...profileData } = data;
    const keycloakId = await KeycloakAdminService.createKeycloakUser({
        name: profileData.name,
        email: profileData.email,
        password,
        role: profileData.role ?? 'USER',
        isBanned: profileData.isBanned
    });

    const user = new User({
        ...profileData,
        authProvider: 'keycloak',
        ...(keycloakId ? { keycloakId } : {})
    });
    return user.save();
};

// Busca una cuenta y oculta las archivadas a quien no sea administrador.
export const getUserById = async (userId: string, userRole?: string): Promise<IUserProfile | null> => {
    const filter: Record<string, unknown> = { _id: userId };

    // Si NO es Admin, solo consulta usuarios activos
    if (userRole !== 'ADMIN') {
        filter.deleted = false;
    }

    const user = await User.findOne(filter);
    if (!user) return null;

    return {
        _id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        storeHostStatus: user.storeHostStatus ?? 'none',
        storeRequestNote: user.storeRequestNote ?? null,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        preferences: normalizePreferences(user.preferences),
        isBanned: user.isBanned,
        deleted: user.deleted,
        deletedAt: user.deletedAt
    };
};

// Devuelve las preferencias de actividades y zona habitual del usuario autenticado.
export const getUserPreferences = async (userId: string): Promise<IUserPreferences | null> => {
    const user = await User.findOne({ _id: userId, deleted: false }).select('preferences');
    if (!user) return null;
    return normalizePreferences(user.preferences);
};

// Actualiza las preferencias de actividades y zona habitual del usuario autenticado.
export const updateUserPreferences = async (userId: string, data: Partial<IUserPreferences>): Promise<IUserPreferences | null> => {
    const user = await User.findOne({ _id: userId, deleted: false });
    if (!user) return null;

    const current = normalizePreferences(user.preferences);
    const favoriteCategories = data.favoriteCategories !== undefined ? normalizeCategories(data.favoriteCategories) : current.favoriteCategories;
    const radiusKm = data.radiusKm !== undefined ? Number(data.radiusKm) : current.radiusKm;

    let location: IUserLocation | undefined = current.location ?? undefined;
    if (data.location === null) {
        location = undefined;
    } else if (data.location !== undefined && Array.isArray(data.location.coordinates)) {
        location = {
            type: 'Point',
            coordinates: [Number(data.location.coordinates[0]), Number(data.location.coordinates[1])],
            addressName: data.location.addressName.trim()
        };
    }

    user.preferences = location ? { favoriteCategories, location, radiusKm } : { favoriteCategories, radiusKm };
    user.markModified('preferences');
    await user.save();

    return normalizePreferences(user.preferences);
};

// Devuelve usuarios por páginas y aplica los filtros de la tabla.
export const getAllUsersPaginated = async (params: UserQueryParams) => {
    // La página y el límite determinan cuántos usuarios se leen de la base de datos.
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.max(1, Number(params.limit) || 10);
    const skip = (page - 1) * limit;

    const sortBy = params.sortBy || 'createdAt';
    const sortOrder = params.sortOrder === 'asc' ? 1 : -1;

    const filter: Record<string, unknown> = {};

    // Las cuentas archivadas solo aparecen cuando un administrador las solicita.
    if (params.userRole !== 'ADMIN') {
        filter.deleted = false;
    } else if (params.showDeleted !== true) {
        filter.deleted = false;
    }

    // Búsqueda por texto (nombre o email)
    if (params.search) {
        filter.$or = [{ name: { $regex: params.search, $options: 'i' } }, { email: { $regex: params.search, $options: 'i' } }];
    }

    if (params.role) filter.role = params.role;
    if (params.storeHostStatus) filter.storeHostStatus = params.storeHostStatus;
    if (params.isBanned !== undefined) filter.isBanned = params.isBanned;

    const [users, totalCount] = await Promise.all([
        User.find(filter)
            .sort({ [sortBy]: sortOrder })
            .skip(skip)
            .limit(limit),
        User.countDocuments(filter)
    ]);

    // Enviamos solo los datos que necesita la tabla y nunca la contraseña.
    const summaries: IUserSummary[] = users.map((user) => ({
        _id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        storeHostStatus: user.storeHostStatus ?? 'none',
        storeRequestNote: user.storeRequestNote ?? null,
        avatarUrl: user.avatarUrl,
        isBanned: Boolean(user.isBanned),
        deleted: user.deleted,
        deletedAt: user.deletedAt
    }));

    return {
        data: summaries,
        totalDocs: totalCount,
        totalPages: Math.ceil(totalCount / limit),
        currentPage: page
    };
};

export const getChatUsers = async (currentUserId: string, search?: string): Promise<IChatUser[]> => {
    const currentUser = await User.findById(currentUserId).select('friends friendRequests').lean();
    const friendIds = new Set((currentUser?.friends ?? []).map((id) => String(id)));
    const incomingIds = new Set((currentUser?.friendRequests ?? []).map((id) => String(id)));

    const filter: Record<string, unknown> = {
        _id: { $ne: currentUserId },
        deleted: false,
        isBanned: false
    };
    if (search && search.trim()) {
        filter.name = { $regex: search.trim(), $options: 'i' };
    }

    // El chat solo necesita mostrar perfiles activos distintos de la cuenta actual.
    const users = await User.find(filter).select('_id name avatarUrl bio friendRequests').sort({ name: 1 }).lean();

    return users.map((user) => {
        const id = String(user._id);
        const isFriend = friendIds.has(id);
        const targetRequests = new Set((user.friendRequests ?? []).map((rid) => String(rid)));
        let requestStatus: FriendRequestStatus = 'none';
        if (isFriend) {
            requestStatus = 'friends';
        } else if (incomingIds.has(id)) {
            requestStatus = 'received';
        } else if (targetRequests.has(currentUserId)) {
            requestStatus = 'sent';
        }

        return {
            _id: id,
            name: user.name,
            avatarUrl: user.avatarUrl ?? undefined,
            bio: user.bio ?? undefined,
            isFriend,
            requestStatus
        };
    });
};

export const getFriends = async (userId: string): Promise<IChatUser[]> => {
    const currentUser = await User.findById(userId)
        .populate({
            path: 'friends',
            match: { deleted: false, isBanned: false },
            select: '_id name avatarUrl bio',
            options: { sort: { name: 1 } }
        })
        .lean();

    const populated = (currentUser?.friends ?? []) as unknown as Array<{
        _id: unknown;
        name: string;
        avatarUrl?: string | null;
        bio?: string | null;
    }>;

    return populated.map((friend) => ({
        _id: String(friend._id),
        name: friend.name,
        avatarUrl: friend.avatarUrl ?? undefined,
        bio: friend.bio ?? undefined,
        isFriend: true,
        requestStatus: 'friends'
    }));
};

export const getFriendRequests = async (userId: string): Promise<IChatUser[]> => {
    const currentUser = await User.findById(userId)
        .populate({
            path: 'friendRequests',
            match: { deleted: false, isBanned: false },
            select: '_id name avatarUrl bio',
            options: { sort: { name: 1 } }
        })
        .lean();

    const populated = (currentUser?.friendRequests ?? []) as unknown as Array<{
        _id: unknown;
        name: string;
        avatarUrl?: string | null;
        bio?: string | null;
    }>;

    return populated.map((requester) => ({
        _id: String(requester._id),
        name: requester.name,
        avatarUrl: requester.avatarUrl ?? undefined,
        bio: requester.bio ?? undefined,
        isFriend: false,
        requestStatus: 'received'
    }));
};

export const addFriend = async (userId: string, friendId: string): Promise<{ status: 'requested' | 'accepted' | 'already_friends' | 'self' | 'not_found'; friend?: IChatUser }> => {
    if (userId === friendId) {
        return { status: 'self' };
    }

    const [currentUser, targetUser] = await Promise.all([
        User.findOne({ _id: userId, deleted: false, isBanned: false }).select('_id name avatarUrl bio friends friendRequests').lean(),
        User.findOne({ _id: friendId, deleted: false, isBanned: false }).select('_id name avatarUrl bio friends').lean()
    ]);

    if (!currentUser || !targetUser) {
        return { status: 'not_found' };
    }

    const alreadyFriends = (currentUser.friends ?? []).some((id) => String(id) === friendId);
    if (alreadyFriends) {
        return {
            status: 'already_friends',
            friend: {
                _id: String(targetUser._id),
                name: targetUser.name,
                avatarUrl: targetUser.avatarUrl ?? undefined,
                bio: targetUser.bio ?? undefined,
                isFriend: true,
                requestStatus: 'friends'
            }
        };
    }

    // Si la otra persona ya nos había enviado solicitud, aceptarla automáticamente para ambos.
    const hasIncomingRequest = (currentUser.friendRequests ?? []).some((id) => String(id) === friendId);
    if (hasIncomingRequest) {
        await Promise.all([
            User.updateOne({ _id: userId }, { $addToSet: { friends: targetUser._id }, $pull: { friendRequests: targetUser._id } }),
            User.updateOne({ _id: friendId }, { $addToSet: { friends: currentUser._id }, $pull: { friendRequests: currentUser._id } })
        ]);

        emitToUser(friendId, 'friend:accepted', {
            _id: String(currentUser._id),
            name: currentUser.name,
            avatarUrl: currentUser.avatarUrl ?? undefined,
            bio: currentUser.bio ?? undefined,
            isFriend: true,
            requestStatus: 'friends'
        });

        return {
            status: 'accepted',
            friend: {
                _id: String(targetUser._id),
                name: targetUser.name,
                avatarUrl: targetUser.avatarUrl ?? undefined,
                bio: targetUser.bio ?? undefined,
                isFriend: true,
                requestStatus: 'friends'
            }
        };
    }

    const updateResult = await User.updateOne({ _id: friendId }, { $addToSet: { friendRequests: currentUser._id } });

    emitToUser(friendId, 'friend:request', {
        _id: String(currentUser._id),
        name: currentUser.name,
        avatarUrl: currentUser.avatarUrl ?? undefined,
        bio: currentUser.bio ?? undefined,
        isFriend: false,
        requestStatus: 'received'
    });

    if (updateResult.modifiedCount > 0) {
        try {
            await NotificationService.createNotification({
                recipientId: String(targetUser._id),
                type: 'FRIEND_REQUEST',
                title: 'Nueva solicitud de amistad',
                message: `${currentUser.name} quiere agregarte como amigo.`,
                actorId: String(currentUser._id)
            });
        } catch (notifyError) {
            Logging.error(notifyError);
        }
    }

    return {
        status: 'requested',
        friend: {
            _id: String(targetUser._id),
            name: targetUser.name,
            avatarUrl: targetUser.avatarUrl ?? undefined,
            bio: targetUser.bio ?? undefined,
            isFriend: false,
            requestStatus: 'sent'
        }
    };
};

export const acceptFriendRequest = async (userId: string, requesterId: string): Promise<{ status: 'accepted' | 'not_found'; friend?: IChatUser }> => {
    const [currentUser, requester] = await Promise.all([
        User.findOne({ _id: userId, deleted: false, isBanned: false }).select('_id name avatarUrl bio friendRequests').lean(),
        User.findOne({ _id: requesterId, deleted: false, isBanned: false }).select('_id name avatarUrl bio').lean()
    ]);

    if (!currentUser || !requester) {
        return { status: 'not_found' };
    }

    const hasRequest = (currentUser.friendRequests ?? []).some((id) => String(id) === requesterId);
    if (!hasRequest) {
        return { status: 'not_found' };
    }

    await Promise.all([
        User.updateOne({ _id: userId }, { $addToSet: { friends: requester._id }, $pull: { friendRequests: requester._id } }),
        User.updateOne({ _id: requesterId }, { $addToSet: { friends: currentUser._id }, $pull: { friendRequests: currentUser._id } })
    ]);

    emitToUser(requesterId, 'friend:accepted', {
        _id: String(currentUser._id),
        name: currentUser.name,
        avatarUrl: currentUser.avatarUrl ?? undefined,
        bio: currentUser.bio ?? undefined,
        isFriend: true,
        requestStatus: 'friends'
    });

    return {
        status: 'accepted',
        friend: {
            _id: String(requester._id),
            name: requester.name,
            avatarUrl: requester.avatarUrl ?? undefined,
            bio: requester.bio ?? undefined,
            isFriend: true,
            requestStatus: 'friends'
        }
    };
};

export const rejectFriendRequest = async (userId: string, requesterId: string): Promise<void> => {
    await User.updateOne({ _id: userId }, { $pull: { friendRequests: requesterId } });
};

export const removeFriend = async (userId: string, friendId: string): Promise<void> => {
    await Promise.all([User.updateOne({ _id: userId }, { $pull: { friends: friendId } }), User.updateOne({ _id: friendId }, { $pull: { friends: userId } })]);
};

// Actualizar un usuario desde el Backoffice y sincronizar cambios (rol, baneo, perfil, contraseña) con Keycloak.
export const updateUser = async (userId: string, data: Partial<IUser> & { password?: string }) => {
    const user = await User.findOne({ _id: userId, deleted: false });
    if (!user) return null;

    const { password, ...profileUpdates } = data;
    const previousState = {
        keycloakId: user.keycloakId,
        email: user.email,
        name: user.name,
        isBanned: user.isBanned,
        deleted: user.deleted
    };

    Object.assign(user, profileUpdates);
    const savedUser = await user.save();

    const syncedKeycloakId = await KeycloakAdminService.updateKeycloakUser(previousState, {
        name: profileUpdates.name,
        email: profileUpdates.email,
        password,
        role: profileUpdates.role,
        isBanned: profileUpdates.isBanned
    });

    if (syncedKeycloakId && !savedUser.keycloakId) {
        savedUser.keycloakId = syncedKeycloakId;
        await savedUser.save();
    }

    return savedUser;
};

// Permite a un usuario autenticado con rol USER solicitar convertirse en tienda (STORE_HOST).
export const requestStoreHost = async (userId: string, note?: string): Promise<IUserProfile | null> => {
    const user = await User.findOne({ _id: userId, deleted: false, isBanned: false });
    if (!user) return null;

    if (user.role === 'STORE_HOST' || user.role === 'ADMIN') {
        return getUserById(String(user._id), user.role);
    }

    const cleanedNote = note?.trim();
    user.storeHostStatus = 'pending';
    user.storeRequestNote = cleanedNote ? cleanedNote : null;
    await user.save();

    try {
        const admins = await User.find({ role: 'ADMIN', deleted: false, isBanned: false }).select('_id').lean();
        await NotificationService.createManyNotifications(
            admins.map((admin) => ({
                recipientId: String(admin._id),
                type: 'STORE_HOST_REQUEST',
                title: 'Nueva solicitud de tienda',
                message: `${user.name} (${user.email}) ha solicitado el rol de tienda (STORE_HOST). Revísalo en el Backoffice.`,
                actorId: String(user._id)
            }))
        );
    } catch (notifyError) {
        Logging.error(notifyError);
    }

    return getUserById(String(user._id), user.role);
};

// Aprueba o rechaza la solicitud de rol STORE_HOST de un usuario desde el Backoffice y sincroniza el rol en Keycloak.
export const reviewStoreHostRequest = async (userId: string, action: 'approve' | 'reject'): Promise<IUserProfile | null> => {
    const user = await User.findOne({ _id: userId, deleted: false });
    if (!user) return null;

    if (action === 'approve') {
        user.role = 'STORE_HOST';
        user.storeHostStatus = 'approved';
    } else {
        if (user.role === 'STORE_HOST') {
            user.role = 'USER';
        }
        user.storeHostStatus = 'rejected';
    }

    await user.save();

    const syncedKeycloakId = await KeycloakAdminService.syncKeycloakUserRole(user, user.role);
    if (syncedKeycloakId && !user.keycloakId) {
        user.keycloakId = syncedKeycloakId;
        await user.save();
    }

    try {
        await NotificationService.createNotification({
            recipientId: String(user._id),
            type: action === 'approve' ? 'STORE_HOST_APPROVED' : 'STORE_HOST_REJECTED',
            title: action === 'approve' ? 'Solicitud de tienda aprobada' : 'Solicitud de tienda rechazada',
            message:
                action === 'approve'
                    ? 'Un administrador ha aprobado tu cuenta como tienda. Ya puedes acceder al Panel de Tienda.'
                    : 'Tu solicitud para registrarte como tienda no ha sido aprobada. Puedes seguir usando la plataforma como usuario.'
        });
    } catch (notifyError) {
        Logging.error(notifyError);
    }

    return getUserById(String(user._id), 'ADMIN');
};

// Recupera una cuenta archivada usando su identificador y la rehabilita en Keycloak si no está baneada.
export const restoreUser = async (userId: string) => {
    const user = await User.findByIdAndUpdate(userId, { deleted: false, deletedAt: null }, { new: true });
    if (user && !user.isBanned) {
        await KeycloakAdminService.syncKeycloakUserStatus(user, true);
    }
    return user;
};

// Archiva una cuenta sin quitarla de la base de datos y la deshabilita en Keycloak.
export const softDeleteUser = async (userId: string) => {
    const user = await User.findByIdAndUpdate(userId, { deleted: true, deletedAt: new Date() }, { new: true });
    if (user) {
        await KeycloakAdminService.syncKeycloakUserStatus(user, false);
    }
    return user;
};

// Archiva varias cuentas en una sola operación y las deshabilita en Keycloak.
export const bulkSoftDeleteUsers = async (ids: string[]) => {
    const users = await User.find({ _id: { $in: ids } }).select('keycloakId email').lean();
    const result = await User.updateMany({ _id: { $in: ids } }, { $set: { deleted: true, deletedAt: new Date() } });
    await Promise.all(users.map((u) => KeycloakAdminService.syncKeycloakUserStatus(u, false)));
    return result;
};

// Elimina una cuenta de forma definitiva en MongoDB y en Keycloak.
export const hardDeleteUser = async (userId: string) => {
    const user = await User.findByIdAndDelete(userId);
    if (user) {
        await KeycloakAdminService.deleteKeycloakUser(user);
    }
    return user;
};

// Elimina varias cuentas de forma definitiva en MongoDB y en Keycloak.
export const bulkHardDeleteUsers = async (ids: string[]) => {
    const users = await User.find({ _id: { $in: ids } }).select('keycloakId email').lean();
    const result = await User.deleteMany({ _id: { $in: ids } });
    await Promise.all(users.map((u) => KeycloakAdminService.deleteKeycloakUser(u)));
    return result;
};

export default {
    createUser,
    getUserById,
    getUserPreferences,
    updateUserPreferences,
    getAllUsersPaginated,
    getChatUsers,
    getFriends,
    getFriendRequests,
    addFriend,
    acceptFriendRequest,
    rejectFriendRequest,
    removeFriend,
    updateUser,
    requestStoreHost,
    reviewStoreHostRequest,
    restoreUser,
    softDeleteUser,
    bulkSoftDeleteUsers,
    hardDeleteUser,
    bulkHardDeleteUsers
};
