import type { Server as HttpServer } from 'http';
import mongoose from 'mongoose';
import { Server, type Socket } from 'socket.io';

import Logging from '../library/Logging';
import { corsOptions } from '../middleware/Cors';
import Activity from '../models/Activity';
import ChatMessage, { type ChatMessageType, type IChatMessageActivity } from '../models/ChatMessage';
import { resolveUserFromToken } from './KeycloakService';

interface ChatMessagePayload {
    room?: unknown;
    text?: unknown;
}

interface ChatJoinPayload {
    room?: unknown;
}

interface AuthenticatedSocket extends Socket {
    userId: string;
    userName: string;
    userRole: string;
}

const isAllowedRoom = (room: string, userId: string): boolean => {
    // Las salas generales y de grupo están disponibles para cualquier usuario conectado.
    if (room === 'general') return true;
    if (/^group:[A-Za-z0-9_-]{1,100}$/.test(room)) return true;

    const directRoom = /^direct:([a-f\d]{24}):([a-f\d]{24})$/i.exec(room);
    if (!directRoom) return false;

    const [firstId, secondId] = [directRoom[1].toLowerCase(), directRoom[2].toLowerCase()].sort();
    return room === `direct:${firstId}:${secondId}` && [firstId, secondId].includes(userId.toLowerCase());
};

const canAccessRoom = async (room: string, userId: string, userRole: string): Promise<boolean> => {
    // Las salas internas con prefijo "admin:" son exclusivas para cuentas ADMIN.
    if (/^admin:[A-Za-z0-9_-]{1,100}$/.test(room)) {
        return userRole === 'ADMIN';
    }

    if (isAllowedRoom(room, userId)) return true;

    const activityRoom = /^activity:([a-f\d]{24})$/i.exec(room);
    if (!activityRoom) return false;

    // Una sala de actividad solo está disponible para sus participantes.
    return Boolean(
        await Activity.exists({
            _id: activityRoom[1],
            deleted: false,
            deletedAt: null,
            'participants.userId': userId
        })
    );
};

const toClientMessage = (message: {
    _id: mongoose.Types.ObjectId;
    room: string;
    userId: mongoose.Types.ObjectId;
    userName: string;
    type?: ChatMessageType;
    text: string;
    activity?: IChatMessageActivity;
    createdAt: Date;
}) => ({
    _id: String(message._id),
    room: message.room,
    user: { _id: String(message.userId), name: message.userName },
    type: message.type ?? 'text',
    text: message.text,
    ...(message.activity
        ? {
              activity: {
                  _id: String(message.activity._id),
                  title: message.activity.title,
                  category: message.activity.category,
                  startTime: message.activity.startTime ? new Date(message.activity.startTime).toISOString() : undefined,
                  addressName: message.activity.addressName
              }
          }
        : {}),
    timestamp: message.createdAt.toISOString()
});

let ioInstance: Server | null = null;

export const emitToUser = (userId: string, event: string, payload: unknown): void => {
    if (ioInstance) {
        ioInstance.to(`user:${userId}`).emit(event, payload);
    }
};

export const buildDirectRoom = (userIdA: string, userIdB: string): string => {
    const [firstId, secondId] = [userIdA.toLowerCase(), userIdB.toLowerCase()].sort();
    return `direct:${firstId}:${secondId}`;
};

export interface DirectActivityMessageInput {
    senderId: string;
    senderName: string;
    recipientId: string;
    type: 'activity_invite' | 'friend_joined_activity';
    text: string;
    activity: {
        _id: mongoose.Types.ObjectId | string;
        title: string;
        category?: string;
        startTime?: Date;
        addressName?: string;
    };
}

export const sendDirectActivityMessage = async (input: DirectActivityMessageInput) => {
    const room = buildDirectRoom(input.senderId, input.recipientId);
    const savedMessage = await ChatMessage.create({
        room,
        userId: input.senderId,
        userName: input.senderName,
        type: input.type,
        text: input.text,
        activity: {
            _id: input.activity._id,
            title: input.activity.title,
            category: input.activity.category,
            startTime: input.activity.startTime,
            addressName: input.activity.addressName
        }
    });

    const clientMessage = toClientMessage(savedMessage);
    if (ioInstance) {
        ioInstance.to(room).emit('chat:message', clientMessage);
        ioInstance.to(`user:${input.recipientId}`).emit('inbox:notification', clientMessage);
    }
    return clientMessage;
};

export const getInboxMessages = async (userId: string) => {
    const lowerId = userId.toLowerCase();
    const messages = await ChatMessage.find({
        room: { $regex: `^direct:.*${lowerId}` },
        userId: { $ne: userId },
        type: { $in: ['activity_invite', 'friend_joined_activity'] }
    })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();

    return messages.map(toClientMessage);
};

export const attachChat = (httpServer: HttpServer): Server => {
    const io = new Server(httpServer, {
        cors: corsOptions
    });
    ioInstance = io;

    const onlineSockets = new Map<string, Set<string>>();

    io.use(async (socket, next) => {
        try {
            // Socket.IO valida el token de Keycloak al conectar porque no usa el interceptor HTTP.
            const token = socket.handshake.auth?.token;
            if (typeof token !== 'string' || !token) throw new Error('Missing token');

            const user = await resolveUserFromToken(token);

            const authenticatedSocket = socket as AuthenticatedSocket;
            authenticatedSocket.userId = String(user._id);
            authenticatedSocket.userName = user.name;
            authenticatedSocket.userRole = user.role;
            next();
        } catch {
            next(new Error('Authentication error'));
        }
    });

    io.on('connection', (rawSocket) => {
        const socket = rawSocket as AuthenticatedSocket;
        void socket.join(`user:${socket.userId}`);
        const userSockets = onlineSockets.get(socket.userId) ?? new Set<string>();
        userSockets.add(socket.id);
        onlineSockets.set(socket.userId, userSockets);
        io.emit('users:online', [...onlineSockets.keys()]);

        socket.on('chat:join', async (payload: ChatJoinPayload) => {
            if (typeof payload?.room !== 'string') {
                socket.emit('chat:error', { message: 'Sala de chat no válida.' });
                return;
            }

            try {
                // Comprobamos los permisos antes de entrar y leer mensajes anteriores.
                if (!(await canAccessRoom(payload.room, socket.userId, socket.userRole))) {
                    socket.emit('chat:error', { message: 'No tienes permiso para entrar en esta sala.' });
                    return;
                }

                await socket.join(payload.room);
                const recentMessages = await ChatMessage.find({ room: payload.room }).sort({ createdAt: -1 }).limit(50).lean();

                socket.emit('chat:history', recentMessages.reverse().map(toClientMessage));
            } catch (error) {
                Logging.error(error);
                socket.emit('chat:error', { message: 'No se pudo cargar el historial del chat.' });
            }
        });

        socket.on('chat:message', async (payload: ChatMessagePayload) => {
            if (typeof payload?.room !== 'string' || !socket.rooms.has(payload.room) || typeof payload.text !== 'string') {
                socket.emit('chat:error', { message: 'Mensaje o sala no válidos.' });
                return;
            }

            const text = payload.text.trim();
            // Se comprueba el contenido antes de guardarlo para evitar mensajes vacíos o enormes.
            if (!text || text.length > 2000) {
                socket.emit('chat:error', { message: 'El mensaje debe tener entre 1 y 2000 caracteres.' });
                return;
            }

            try {
                // El autor se toma de la conexión autenticada y no de los datos del navegador.
                if (!(await canAccessRoom(payload.room, socket.userId, socket.userRole))) {
                    socket.emit('chat:error', { message: 'No tienes permiso para enviar mensajes en esta sala.' });
                    return;
                }

                const savedMessage = await ChatMessage.create({
                    room: payload.room,
                    userId: socket.userId,
                    userName: socket.userName,
                    text
                });
                io.to(payload.room).emit('chat:message', toClientMessage(savedMessage));
            } catch (error) {
                Logging.error(error);
                socket.emit('chat:error', { message: 'No se pudo guardar el mensaje.' });
            }
        });

        socket.on('disconnect', () => {
            const connectedSockets = onlineSockets.get(socket.userId);
            connectedSockets?.delete(socket.id);
            if (connectedSockets?.size === 0) onlineSockets.delete(socket.userId);
            io.emit('users:online', [...onlineSockets.keys()]);
        });
    });

    return io;
};
