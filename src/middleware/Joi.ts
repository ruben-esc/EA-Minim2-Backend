import Joi, { ObjectSchema } from 'joi';
import { NextFunction, Request, Response } from 'express';

import { IUser } from '../models/User';
import { IActivity } from '../models/Activity';
import { IReport } from '../models/Report';
import { ICategory } from '../models/Category';

// Función que valida los datos del body.
// stripUnknown: true elimina automáticamente campos de sistema (_id, createdAt, etc.) sin lanzar error 422.
export const ValidateJoi = (schema: ObjectSchema, errorStatus = 422) => {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const validatedBody = await schema.validateAsync(req.body, {
                abortEarly: false,
                stripUnknown: true
            });
            req.body = validatedBody; // Asigna valores por defecto y tipos saneados (ej: Date)
            next();
        } catch (error) {
            if (error instanceof Error && 'details' in error) {
                (error as Error & { status?: number }).status = errorStatus;
            }
            next(error);
        }
    };
};

// Un id de MongoDB tiene 24 caracteres hexadecimales
const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

// Comprueba el id que llega en los parámetros de la URL
export const ValidateId = (paramName: string) => {
    return (req: Request, res: Response, next: NextFunction) => {
        const id = req.params[paramName];

        if (typeof id !== 'string' || !OBJECT_ID.test(id)) {
            return res.status(400).json({ message: `${paramName} no es un id válido` });
        }

        next();
    };
};

const coordinatesSchema = Joi.array()
    .ordered(
        Joi.number().min(-180).max(180).required(), // longitud
        Joi.number().min(-90).max(90).required() // latitud
    )
    .length(2);

// ============================================================================
// ESQUEMAS DE VALIDACIÓN DE LA APLICACIÓN
// ============================================================================
export const Schemas = {
    // ------------------------------------------------------------------------
    // USUARIOS
    // ------------------------------------------------------------------------
    user: {
        create: Joi.object<IUser & { password?: string }>({
            name: Joi.string().min(2).required(),
            email: Joi.string().email().required(),
            password: Joi.string().min(6).required(),
            role: Joi.string().valid('USER', 'STORE_HOST', 'ADMIN').default('USER'),
            avatarUrl: Joi.string().uri().optional(),
            bio: Joi.string().max(500).optional(),
            isBanned: Joi.boolean().optional()
        }),
        update: Joi.object<IUser & { password?: string }>({
            name: Joi.string().min(2).optional(),
            email: Joi.string().email().optional(),
            password: Joi.string().min(6).optional(),
            role: Joi.string().valid('USER', 'STORE_HOST', 'ADMIN').optional(),
            avatarUrl: Joi.string().uri().allow('').optional(),
            bio: Joi.string().max(500).allow('').optional(),
            isBanned: Joi.boolean().optional()
        }).min(1),
        requestStoreHost: Joi.object({
            storeRequestNote: Joi.string().trim().max(500).allow('').optional()
        }),
        reviewStoreHost: Joi.object({
            action: Joi.string().valid('approve', 'reject').required()
        }),
        preferences: Joi.object({
            favoriteCategories: Joi.array()
                .items(Joi.string().uppercase().trim().min(1).max(50))
                .optional()
                .messages({
                    'array.base': 'favoriteCategories debe ser una lista de categorías'
                }),
            location: Joi.object({
                type: Joi.string().valid('Point').default('Point').messages({
                    'any.only': 'location.type debe ser "Point"'
                }),
                coordinates: Joi.array()
                    .ordered(
                        Joi.number().min(-180).max(180).required().messages({
                            'number.base': 'La longitud debe ser un número válido',
                            'number.min': 'La longitud debe estar entre -180 y 180',
                            'number.max': 'La longitud debe estar entre -180 y 180',
                            'any.required': 'La longitud es obligatoria'
                        }),
                        Joi.number().min(-90).max(90).required().messages({
                            'number.base': 'La latitud debe ser un número válido',
                            'number.min': 'La latitud debe estar entre -90 y 90',
                            'number.max': 'La latitud debe estar entre -90 y 90',
                            'any.required': 'La latitud es obligatoria'
                        })
                    )
                    .length(2)
                    .required()
                    .messages({
                        'array.base': 'Las coordenadas deben ser un array [longitud, latitud]',
                        'array.length': 'Las coordenadas deben contener exactamente 2 valores: [longitud, latitud]',
                        'array.orderedLength': 'Las coordenadas deben contener exactamente 2 valores: [longitud, latitud]',
                        'array.includesRequiredUnknowns': 'Las coordenadas deben contener exactamente 2 valores: [longitud, latitud]',
                        'any.required': 'Las coordenadas [longitud, latitud] son obligatorias'
                    }),
                addressName: Joi.string().trim().min(2).max(200).required().messages({
                    'string.empty': 'El nombre de la dirección no puede estar vacío',
                    'string.min': 'El nombre de la dirección debe tener al menos 2 caracteres',
                    'any.required': 'El nombre de la dirección es obligatorio'
                })
            })
                .allow(null)
                .optional(),
            radiusKm: Joi.number().min(1).optional().messages({
                'number.base': 'El radio máximo en kilómetros debe ser un número válido',
                'number.min': 'El radio máximo debe ser mayor o igual a 1 km'
            })
        })
    },

    // ------------------------------------------------------------------------
    // ACTIVIDADES (DEPORTE Y OCIO)
    // ------------------------------------------------------------------------
    activity: {
        create: Joi.object<IActivity>({
            creatorId: Joi.string().regex(OBJECT_ID).optional(),
            title: Joi.string().required().example('Pachanga 3v3 Baloncesto'),
            description: Joi.string().required().example('Quedada casual para jugar unos partidos'),
            category: Joi.string().uppercase().trim().min(2).max(50).required(),
            subcategory: Joi.string().uppercase().trim().min(2).max(50).required(),
            modality: Joi.string().valid('CASUAL', 'ORGANIZED').default('CASUAL'),
            status: Joi.string().valid('OPEN', 'FULL', 'COMPLETED', 'CANCELLED').default('OPEN'),

            location: Joi.object({
                type: Joi.string().valid('Point').default('Point'),
                coordinates: coordinatesSchema.optional().example([-3.123456, 40.123456]),
                addressName: Joi.string().trim().min(2).max(200).required().example('Pistas UPC Castelldefels'),
                isStoreLocation: Joi.boolean().default(false)
            }).required(),

            route: Joi.object({
                distanceKm: Joi.number().min(0).optional(),
                paceTarget: Joi.string().allow('').optional(),
                path: Joi.object({
                    type: Joi.string().valid('LineString').default('LineString'),
                    coordinates: Joi.array().items(Joi.array().items(Joi.number()).length(2)).min(2).optional()
                })
                    .allow(null)
                    .optional()
            })
                .allow(null)
                .optional(),

            schedule: Joi.object({
                startTime: Joi.date().required(),
                endTime: Joi.date().greater(Joi.ref('startTime')).required()
            }).required(),

            capacity: Joi.object({
                minParticipants: Joi.number().min(1).default(2),
                maxParticipants: Joi.number().min(1).required()
            }).required(),

            pricing: Joi.object({
                price: Joi.number().min(0).default(0),
                prizeInfo: Joi.string().allow('').optional()
            }).default({ price: 0 }),

            participants: Joi.array()
                .items(
                    Joi.object({
                        userId: Joi.string().regex(OBJECT_ID).required(),
                        name: Joi.string().required(),
                        avatarUrl: Joi.string().allow('').optional(),
                        joinedAt: Joi.date().optional()
                    })
                )
                .optional()
        }),

        update: Joi.object<IActivity>({
            creatorId: Joi.string().regex(OBJECT_ID).optional(),
            title: Joi.string().optional(),
            description: Joi.string().optional(),
            category: Joi.string().uppercase().trim().min(2).max(50).optional(),
            subcategory: Joi.string().uppercase().trim().min(2).max(50).optional(),
            modality: Joi.string().valid('CASUAL', 'ORGANIZED').optional(),
            status: Joi.string().valid('OPEN', 'FULL', 'COMPLETED', 'CANCELLED').optional(),

            location: Joi.object({
                type: Joi.string().valid('Point').default('Point'),
                coordinates: coordinatesSchema.optional().example([-3.123456, 40.123456]),
                addressName: Joi.string().trim().min(2).max(200).required().example('Pistas UPC Castelldefels'),
                isStoreLocation: Joi.boolean().default(false)
            }).optional(),

            route: Joi.object({
                distanceKm: Joi.number().min(0).optional(),
                paceTarget: Joi.string().allow('').optional(),
                path: Joi.object({
                    type: Joi.string().valid('LineString').default('LineString'),
                    coordinates: Joi.array().items(Joi.array().items(Joi.number()).length(2)).min(2).optional()
                })
                    .allow(null)
                    .optional()
            })
                .allow(null)
                .optional(),

            schedule: Joi.object({
                startTime: Joi.date().optional(),
                endTime: Joi.date().optional()
            }).optional(),

            capacity: Joi.object({
                minParticipants: Joi.number().min(1).optional(),
                maxParticipants: Joi.number().min(1).optional()
            }).optional(),

            pricing: Joi.object({
                price: Joi.number().min(0).optional(),
                prizeInfo: Joi.string().allow('').optional()
            }).optional(),

            participants: Joi.array().optional()
        }).min(1)
    },

    // ------------------------------------------------------------------------
    // CATEGORÍAS Y SUBCATEGORÍAS
    // ------------------------------------------------------------------------
    category: {
        create: Joi.object<ICategory>({
            name: Joi.string().min(2).required(),
            slug: Joi.string().uppercase().trim().min(2).max(50).required(),
            subcategories: Joi.array()
                .items(
                    Joi.object({
                        name: Joi.string().min(2).required(),
                        slug: Joi.string().uppercase().trim().min(2).max(50).required()
                    })
                )
                .default([])
        }),
        update: Joi.object<Partial<ICategory>>({
            name: Joi.string().min(2).optional(),
            slug: Joi.string().uppercase().trim().min(2).max(50).optional(),
            subcategories: Joi.array()
                .items(
                    Joi.object({
                        name: Joi.string().min(2).required(),
                        slug: Joi.string().uppercase().trim().min(2).max(50).required()
                    })
                )
                .optional()
        }).min(1),

        addSubcategory: Joi.object({
            name: Joi.string().min(2).required(),
            slug: Joi.string().uppercase().trim().min(2).max(50).required()
        })
    },

    // ------------------------------------------------------------------------
    // REPORTES DE MODERACIÓN
    // ------------------------------------------------------------------------
    report: {
        create: Joi.object<IReport>({
            targetType: Joi.string().valid('ACTIVITY', 'USER').required(),
            targetId: Joi.string().regex(OBJECT_ID).required(),
            reason: Joi.string().valid('SPAM', 'INAPPROPRIATE', 'NO_SHOW', 'FAKE_LOCATION', 'OTHER').required(),
            description: Joi.string().min(5).max(1000).required()
        }),
        update: Joi.object<Partial<IReport>>({
            status: Joi.string().valid('PENDING', 'REVIEWED', 'RESOLVED', 'DISMISSED').optional(),
            adminNotes: Joi.string().max(500).allow('').optional(),
            reason: Joi.string().valid('SPAM', 'INAPPROPRIATE', 'NO_SHOW', 'FAKE_LOCATION', 'OTHER').optional(),
            description: Joi.string().min(5).max(1000).optional()
        }).min(1)
    }
};
