import { NextFunction, Request, Response } from 'express';
import type { AuthUser } from '../models/User';
import { resolveUserFromToken } from '../services/KeycloakService';

declare global {
    namespace Express {
        interface Request {
            user?: AuthUser;
        }
    }
}

export const VerifyToken = async (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;

    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Falta el token' });
    }

    const token = header.slice('Bearer '.length);

    try {
        const user = await resolveUserFromToken(token);
        req.user = {
            id: String(user._id),
            role: user.role,
            keycloakId: user.keycloakId ?? undefined
        };
        next();
    } catch (error) {
        next(error);
    }
};

export const RequireAdmin = (req: Request, res: Response, next: NextFunction) => {
    if (req.user?.role !== 'ADMIN') {
        return res.status(403).json({ message: 'Se requiere el rol ADMIN' });
    }

    next();
};

export default VerifyToken;
