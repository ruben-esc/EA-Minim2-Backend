import { NextFunction, Request, Response } from 'express';
import UserService from '../services/UserService';
import { getInboxMessages } from '../services/ChatService';
import { UserRole, StoreHostStatus } from '../models/User';

// Devuelve el usuario con sesión a partir del token en req.user
const readMe = async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
        res.status(401).json({ message: 'Falta el token' });
        return;
    }

    try {
        const user = await UserService.getUserById(req.user.id, req.user.role);

        if (user) {
            res.status(200).json({ user });
        } else {
            res.status(404).json({ message: 'not found' });
        }
    } catch (error) {
        next(error);
    }
};

// Devuelve las preferencias del usuario autenticado (con valores por defecto si aún no se han configurado)
const readMyPreferences = async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
        res.status(401).json({ message: 'Falta el token' });
        return;
    }

    try {
        const preferences = await UserService.getUserPreferences(req.user.id);
        if (preferences) {
            res.status(200).json({ preferences });
        } else {
            res.status(404).json({ message: 'Usuario no encontrado' });
        }
    } catch (error) {
        next(error);
    }
};

// Actualiza las preferencias del usuario autenticado
const updateMyPreferences = async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
        res.status(401).json({ message: 'Falta el token' });
        return;
    }

    try {
        const preferences = await UserService.updateUserPreferences(req.user.id, req.body);
        if (preferences) {
            res.status(200).json({ preferences });
        } else {
            res.status(404).json({ message: 'Usuario no encontrado' });
        }
    } catch (error) {
        next(error);
    }
};

// Operaciones de usuarios para el panel de administración.

// Crear usuario nuevo (Alta directa desde Admin o Registro)
const createUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const user = await UserService.createUser(req.body);
        res.status(201).json({ user });
    } catch (error) {
        next(error);
    }
};

// Leer usuario por ID
const readUser = async (req: Request<{ userId: string }>, res: Response, next: NextFunction) => {
    const userId = req.params.userId;
    const userRole = req.user?.role;

    try {
        const user = await UserService.getUserById(userId, userRole);
        if (user) {
            res.status(200).json({ user });
        } else {
            res.status(404).json({ message: 'not found' });
        }
    } catch (error) {
        next(error);
    }
};

// Leer usuarios paginados con filtros (Tabla Backoffice)
const readAllPaginated = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await UserService.getAllUsersPaginated({
            page: Number(req.query.page),
            limit: Number(req.query.limit),
            sortBy: req.query.sortBy as string,
            sortOrder: req.query.sortOrder as 'asc' | 'desc',
            search: req.query.search as string,
            role: req.query.role as UserRole,
            storeHostStatus: req.query.storeHostStatus as StoreHostStatus,
            isBanned: req.query.isBanned === 'true' ? true : req.query.isBanned === 'false' ? false : undefined,
            showDeleted: req.query.showDeleted === 'true',
            userRole: req.user?.role
        });

        res.status(200).json(result);
    } catch (error) {
        next(error);
    }
};

const readChatUsers = async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Falta el token' });
    }

    try {
        // Devolvemos solo los datos básicos necesarios para iniciar una conversación.
        const search = typeof req.query.search === 'string' ? req.query.search : undefined;
        const users = await UserService.getChatUsers(req.user.id, search);
        return res.status(200).json({ users });
    } catch (error) {
        return next(error);
    }
};

const readFriends = async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Falta el token' });
    }

    try {
        const friends = await UserService.getFriends(req.user.id);
        return res.status(200).json({ friends });
    } catch (error) {
        return next(error);
    }
};

const addFriend = async (req: Request<{ friendId: string }>, res: Response, next: NextFunction) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Falta el token' });
    }

    try {
        const result = await UserService.addFriend(req.user.id, req.params.friendId);
        if (result.status === 'self') {
            return res.status(400).json({ message: 'No puedes agregarte a ti mismo como amigo' });
        }
        if (result.status === 'not_found') {
            return res.status(404).json({ message: 'Usuario no encontrado' });
        }
        return res.status(200).json({ status: result.status, friend: result.friend });
    } catch (error) {
        return next(error);
    }
};

const readFriendRequests = async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Falta el token' });
    }

    try {
        const requests = await UserService.getFriendRequests(req.user.id);
        return res.status(200).json({ requests });
    } catch (error) {
        return next(error);
    }
};

const acceptFriendRequest = async (req: Request<{ friendId: string }>, res: Response, next: NextFunction) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Falta el token' });
    }

    try {
        const result = await UserService.acceptFriendRequest(req.user.id, req.params.friendId);
        if (result.status === 'not_found') {
            return res.status(404).json({ message: 'Solicitud de amistad no encontrada' });
        }
        return res.status(200).json({ friend: result.friend });
    } catch (error) {
        return next(error);
    }
};

const rejectFriendRequest = async (req: Request<{ friendId: string }>, res: Response, next: NextFunction) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Falta el token' });
    }

    try {
        await UserService.rejectFriendRequest(req.user.id, req.params.friendId);
        return res.status(204).send();
    } catch (error) {
        return next(error);
    }
};

const removeFriend = async (req: Request<{ friendId: string }>, res: Response, next: NextFunction) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Falta el token' });
    }

    try {
        await UserService.removeFriend(req.user.id, req.params.friendId);
        return res.status(204).send();
    } catch (error) {
        return next(error);
    }
};

const readInbox = async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Falta el token' });
    }

    try {
        const messages = await getInboxMessages(req.user.id);
        return res.status(200).json({ messages });
    } catch (error) {
        return next(error);
    }
};

// Actualizar datos de usuario
const updateUser = async (req: Request<{ userId: string }>, res: Response, next: NextFunction) => {
    const userId = req.params.userId;

    try {
        const user = await UserService.updateUser(userId, req.body);
        if (user) {
            res.status(200).json({ user });
        } else {
            res.status(404).json({ message: 'not found' });
        }
    } catch (error) {
        next(error);
    }
};

// Permite al usuario autenticado solicitar el rol de tienda (STORE_HOST)
const requestStoreHost = async (req: Request<{}, {}, { storeRequestNote?: string }>, res: Response, next: NextFunction) => {
    if (!req.user) {
        res.status(401).json({ message: 'Falta el token' });
        return;
    }

    try {
        const user = await UserService.requestStoreHost(req.user.id, req.body?.storeRequestNote);
        if (user) {
            res.status(200).json({ user });
        } else {
            res.status(404).json({ message: 'Usuario no encontrado' });
        }
    } catch (error) {
        next(error);
    }
};

// Aprueba o rechaza la solicitud de tienda (STORE_HOST) de un usuario
const reviewStoreHost = async (req: Request<{ userId: string }, {}, { action: 'approve' | 'reject' }>, res: Response, next: NextFunction) => {
    try {
        const user = await UserService.reviewStoreHostRequest(req.params.userId, req.body.action);
        if (user) {
            res.status(200).json({ user });
        } else {
            res.status(404).json({ message: 'Usuario no encontrado' });
        }
    } catch (error) {
        next(error);
    }
};

// Archiva una cuenta sin eliminar sus datos.
const softDeleteUser = async (req: Request<{ userId: string }>, res: Response, next: NextFunction) => {
    const userId = req.params.userId;

    try {
        const user = await UserService.softDeleteUser(userId);
        if (user) {
            res.status(204).send();
        } else {
            res.status(404).json({ message: 'not found' });
        }
    } catch (error) {
        next(error);
    }
};

// Archiva varias cuentas en una sola operación.
const bulkSoftDelete = async (req: Request<{}, {}, { ids: string[] }>, res: Response, next: NextFunction) => {
    try {
        const { ids } = req.body;
        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            res.status(400).json({ message: 'Se requiere un array de IDs' });
            return;
        }

        await UserService.bulkSoftDeleteUsers(ids);
        res.status(204).send();
    } catch (error) {
        next(error);
    }
};

// Recupera una cuenta archivada.
const restoreUser = async (req: Request<{ userId: string }>, res: Response, next: NextFunction) => {
    const userId = req.params.userId;

    try {
        const user = await UserService.restoreUser(userId);
        if (user) {
            res.status(200).json({ user });
        } else {
            res.status(404).json({ message: 'Usuario no encontrado' });
        }
    } catch (error) {
        next(error);
    }
};

// Elimina una cuenta de forma definitiva.
const hardDeleteUser = async (req: Request<{ userId: string }>, res: Response, next: NextFunction) => {
    const userId = req.params.userId;

    try {
        const user = await UserService.hardDeleteUser(userId);
        if (user) {
            res.status(204).send();
        } else {
            res.status(404).json({ message: 'not found' });
        }
    } catch (error) {
        next(error);
    }
};

// Elimina varias cuentas de forma definitiva.
const bulkHardDelete = async (req: Request<{}, {}, { ids: string[] }>, res: Response, next: NextFunction) => {
    try {
        const { ids } = req.body;
        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            res.status(400).json({ message: 'Se requiere un array de IDs' });
            return;
        }

        await UserService.bulkHardDeleteUsers(ids);
        res.status(204).send();
    } catch (error) {
        next(error);
    }
};

export default {
    readMe,
    readMyPreferences,
    updateMyPreferences,
    createUser,
    readUser,
    readAllPaginated,
    readChatUsers,
    readFriends,
    readFriendRequests,
    addFriend,
    acceptFriendRequest,
    rejectFriendRequest,
    removeFriend,
    readInbox,
    updateUser,
    requestStoreHost,
    reviewStoreHost,
    restoreUser,
    softDeleteUser,
    bulkSoftDelete,
    hardDeleteUser,
    bulkHardDelete
};
