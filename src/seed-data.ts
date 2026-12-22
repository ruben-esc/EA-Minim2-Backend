import { IUser } from './models/User';
import { IActivity } from './models/Activity';
import { IReport } from './models/Report';

// Datos iniciales de los perfiles en MongoDB.
// Las credenciales de inicio de sesión se gestionan en Keycloak (keycloak/realm-export.json).
export const DEFAULT_ADMIN: Partial<IUser> = {
    name: 'Administrador',
    email: 'admin@backoffice.com',
    role: 'ADMIN',
    bio: 'Administrador principal del Backoffice'
};

export const SEED_USERS: Partial<IUser>[] = [
    DEFAULT_ADMIN,
    {
        name: 'Goblin Games Store',
        email: 'tienda@goblingames.com',
        role: 'STORE_HOST',
        bio: 'Tienda especializada en TCG y juegos de mesa'
    },
    {
        name: 'Marc R.',
        email: 'marc@usuario.com',
        role: 'USER',
        bio: 'Aficionado al baloncesto y running'
    },
    {
        name: 'Laura S.',
        email: 'laura@usuario.com',
        role: 'USER',
        bio: 'Jugadora de cartas coleccionables'
    }
];

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

// Crea actividades de ejemplo coherentes en aforo, estado y coordenadas separadas para el mapa.
export const getSeedActivities = (adminId: string, storeId: string, marcId: string, lauraId?: string): Partial<IActivity>[] => [
    {
        creatorId: marcId,
        title: 'Pachanga 3v3 Baloncesto UPC',
        description: 'Buscamos jugadores para completar partido casual de basket en las pistas exteriores.',
        category: 'SPORT',
        subcategory: 'BASKETBALL',
        modality: 'CASUAL',
        status: 'OPEN',
        location: {
            type: 'Point',
            coordinates: [1.986612, 41.275648],
            addressName: "Carrer d'Esteve Terradas 7, 08860, Castelldefels, Cataluña",
            isStoreLocation: false
        },
        schedule: {
            startTime: new Date(Date.now() + DAY_MS), // +1 día
            endTime: new Date(Date.now() + DAY_MS + 2 * HOUR_MS)
        },
        capacity: {
            minParticipants: 4,
            maxParticipants: 6
        },
        pricing: {
            price: 0
        },
        participants: [
            {
                userId: marcId,
                name: 'Marc R.',
                joinedAt: new Date()
            }
        ]
    },
    {
        creatorId: storeId,
        title: 'Torneo Local One Piece TCG',
        description: 'Torneo semanal en tienda física. Construido a 50 cartas. Premios para el TOP 4.',
        category: 'LEISURE',
        subcategory: 'TCG_BOARDGAMES',
        modality: 'ORGANIZED',
        status: 'OPEN',
        location: {
            type: 'Point',
            coordinates: [2.159421, 41.392483],
            addressName: 'Carrer de Balmes 100, 08008, Barcelona, Cataluña',
            isStoreLocation: true
        },
        schedule: {
            startTime: new Date(Date.now() + 2 * DAY_MS), // +2 días
            endTime: new Date(Date.now() + 2 * DAY_MS + 4 * HOUR_MS)
        },
        capacity: {
            minParticipants: 8,
            maxParticipants: 16
        },
        pricing: {
            price: 5.0,
            prizeInfo: 'Sobres de expansión para los mejores clasificados'
        },
        participants: lauraId ? [{ userId: lauraId, name: 'Laura S.', joinedAt: new Date() }] : []
    },
    {
        creatorId: marcId,
        title: 'Entrenamiento Running 5K Paseo Marítimo',
        description: 'Salida suave a ritmo de 5:30 min/km por el paseo marítimo.',
        category: 'SPORT',
        subcategory: 'RUNNING',
        modality: 'CASUAL',
        status: 'OPEN',
        location: {
            type: 'Point',
            coordinates: [1.732453, 41.217723],
            addressName: 'Passeig Marítim 45, 08800, Vilanova i la Geltrú, Cataluña',
            isStoreLocation: false
        },
        route: {
            distanceKm: 5.2,
            paceTarget: '5:30 min/km',
            path: {
                type: 'LineString',
                coordinates: [
                    [1.732453, 41.217723],
                    [1.73812, 41.21941],
                    [1.74458, 41.22105]
                ]
            }
        },
        schedule: {
            startTime: new Date(Date.now() + 3 * DAY_MS), // +3 días
            endTime: new Date(Date.now() + 3 * DAY_MS + HOUR_MS)
        },
        capacity: {
            minParticipants: 2,
            maxParticipants: 10
        },
        pricing: {
            price: 0
        },
        participants: [
            {
                userId: marcId,
                name: 'Marc R.',
                joinedAt: new Date()
            }
        ]
    },
    {
        creatorId: storeId,
        title: 'Noche Retro Arcade & Street Fighter',
        description: 'Sesión libre de recreativas clásicas y mini torneo eliminatorio de Street Fighter III.',
        category: 'LEISURE',
        subcategory: 'ARCADE',
        modality: 'ORGANIZED',
        status: 'OPEN',
        location: {
            type: 'Point',
            coordinates: [2.174401, 41.398371],
            addressName: 'Carrer de Marina 165, 08013, Barcelona, Cataluña',
            isStoreLocation: true
        },
        schedule: {
            startTime: new Date(Date.now() + 4 * DAY_MS), // +4 días
            endTime: new Date(Date.now() + 4 * DAY_MS + 3 * HOUR_MS)
        },
        capacity: {
            minParticipants: 4,
            maxParticipants: 12
        },
        pricing: {
            price: 3.5,
            prizeInfo: 'Vale de 15€ en consumiciones y fichas extra'
        },
        participants: [
            {
                userId: adminId,
                name: 'Administrador',
                joinedAt: new Date()
            }
        ]
    },
    {
        // Plazas llenas (2/2) con participantes reales -> ideal para probar marcador GRIS en mapa
        creatorId: storeId,
        title: 'Duelo 1v1 Baloncesto King of the Court',
        description: 'Mini torneo rápido a eliminación directa. Plazas completas.',
        category: 'SPORT',
        subcategory: 'BASKETBALL',
        modality: 'ORGANIZED',
        status: 'FULL',
        location: {
            type: 'Point',
            coordinates: [2.114952, 41.380896],
            addressName: 'Avinguda Diagonal 695, 08028, Barcelona, Cataluña',
            isStoreLocation: false
        },
        schedule: {
            startTime: new Date(Date.now() + 5 * DAY_MS), // +5 días
            endTime: new Date(Date.now() + 5 * DAY_MS + 2 * HOUR_MS)
        },
        capacity: {
            minParticipants: 2,
            maxParticipants: 2
        },
        pricing: {
            price: 5,
            prizeInfo: 'Balón oficial de competición para el ganador'
        },
        participants: [
            {
                userId: marcId,
                name: 'Marc R.',
                joinedAt: new Date()
            },
            {
                userId: lauraId ?? adminId,
                name: lauraId ? 'Laura S.' : 'Administrador',
                joinedAt: new Date()
            }
        ]
    },
    {
        creatorId: storeId,
        title: 'Tarde de Juegos de Mesa: Catan y Carcassonne',
        description: 'Trae tus juegos o prueba los de la ludoteca de la tienda. Ideal para principiantes.',
        category: 'LEISURE',
        subcategory: 'TCG_BOARDGAMES',
        modality: 'CASUAL',
        status: 'OPEN',
        location: {
            type: 'Point',
            coordinates: [1.978122, 41.280145],
            addressName: 'Avinguda de la Constitució 112, 08860, Castelldefels, Cataluña',
            isStoreLocation: true
        },
        schedule: {
            startTime: new Date(Date.now() + 6 * DAY_MS), // +6 días
            endTime: new Date(Date.now() + 6 * DAY_MS + 3 * HOUR_MS)
        },
        capacity: {
            minParticipants: 3,
            maxParticipants: 8
        },
        pricing: {
            price: 0
        },
        participants: []
    },
    {
        creatorId: marcId,
        title: 'Series en Pista Atletismo 10x400m',
        description: 'Entrenamiento interválico exigente para preparar 10K sub-40.',
        category: 'SPORT',
        subcategory: 'RUNNING',
        modality: 'CASUAL',
        status: 'OPEN',
        location: {
            type: 'Point',
            coordinates: [2.04421, 41.32154],
            addressName: 'Carrer de la Muntañeta 1, 08830, Sant Boi de Llobregat, Cataluña',
            isStoreLocation: false
        },
        route: {
            distanceKm: 8.0,
            paceTarget: '4:05 min/km',
            path: {
                type: 'LineString',
                coordinates: [
                    [2.04421, 41.32154],
                    [2.0451, 41.3223]
                ]
            }
        },
        schedule: {
            startTime: new Date(Date.now() + 7 * DAY_MS), // +7 días
            endTime: new Date(Date.now() + 7 * DAY_MS + 1.5 * HOUR_MS)
        },
        capacity: {
            minParticipants: 2,
            maxParticipants: 6
        },
        pricing: {
            price: 0
        },
        participants: []
    },
    {
        // Ubicación distinta (Gràcia) para no solaparse con Balmes 100 en el mapa
        creatorId: storeId,
        title: 'Draft Magic: The Gathering',
        description: 'Formato Booster Draft con 3 sobres por jugador. Rondas suizas.',
        category: 'LEISURE',
        subcategory: 'TCG_BOARDGAMES',
        modality: 'ORGANIZED',
        status: 'OPEN',
        location: {
            type: 'Point',
            coordinates: [2.15678, 41.40291],
            addressName: 'Carrer Gran de Gràcia 84, 08012, Barcelona, Cataluña',
            isStoreLocation: true
        },
        schedule: {
            startTime: new Date(Date.now() + 8 * DAY_MS), // +8 días
            endTime: new Date(Date.now() + 8 * DAY_MS + 4 * HOUR_MS)
        },
        capacity: {
            minParticipants: 6,
            maxParticipants: 8
        },
        pricing: {
            price: 15,
            prizeInfo: 'Sobres Promo Foil para los 3 primeros'
        },
        participants: lauraId ? [{ userId: lauraId, name: 'Laura S.', joinedAt: new Date() }] : []
    },
    {
        creatorId: marcId,
        title: 'Quedada Pinball y Ritmo (DDR / Pump It Up)',
        description: 'Tarde casual probando máquinas de baile y pinballs clásicos.',
        category: 'LEISURE',
        subcategory: 'ARCADE',
        modality: 'CASUAL',
        status: 'OPEN',
        location: {
            type: 'Point',
            coordinates: [2.126891, 41.358742],
            addressName: 'Avinguda de la Granvia 75, 08908, L’Hospitalet de Llobregat, Cataluña',
            isStoreLocation: false
        },
        schedule: {
            startTime: new Date(Date.now() + 9 * DAY_MS), // +9 días
            endTime: new Date(Date.now() + 9 * DAY_MS + 3 * HOUR_MS)
        },
        capacity: {
            minParticipants: 2,
            maxParticipants: 6
        },
        pricing: {
            price: 0
        },
        participants: []
    },
    {
        // Actividad pasada con coordenadas propias (Poblenou) para probar estado COMPLETED
        creatorId: storeId,
        title: 'Entrenamiento Tiro Libre y Triple Basket',
        description: 'Sesión pasada realizada la semana anterior para probar historial completado.',
        category: 'SPORT',
        subcategory: 'BASKETBALL',
        modality: 'CASUAL',
        status: 'COMPLETED',
        location: {
            type: 'Point',
            coordinates: [2.20145, 41.39892],
            addressName: 'Rambla del Poblenou 42, 08005, Barcelona, Cataluña',
            isStoreLocation: false
        },
        schedule: {
            startTime: new Date(Date.now() - 2 * DAY_MS), // Hace 2 días
            endTime: new Date(Date.now() - 2 * DAY_MS + 2 * HOUR_MS)
        },
        capacity: {
            minParticipants: 2,
            maxParticipants: 8
        },
        pricing: {
            price: 0
        },
        participants: [
            {
                userId: marcId,
                name: 'Marc R.',
                joinedAt: new Date(Date.now() - 3 * DAY_MS)
            },
            {
                userId: adminId,
                name: 'Administrador',
                joinedAt: new Date(Date.now() - 3 * DAY_MS)
            }
        ]
    },
    {
        creatorId: marcId,
        title: 'Trail Nocturno Montjuïc',
        description: 'Actividad cancelada por previsión de lluvia fuerte.',
        category: 'SPORT',
        subcategory: 'RUNNING',
        modality: 'ORGANIZED',
        status: 'CANCELLED',
        location: {
            type: 'Point',
            coordinates: [2.152694, 41.364133],
            addressName: 'Passeig Olímpic 15, 08038, Barcelona, Cataluña',
            isStoreLocation: false
        },
        schedule: {
            startTime: new Date(Date.now() + DAY_MS),
            endTime: new Date(Date.now() + DAY_MS + 2 * HOUR_MS)
        },
        capacity: {
            minParticipants: 5,
            maxParticipants: 20
        },
        pricing: {
            price: 2.0
        },
        participants: []
    },
    {
        // Segunda actividad FULL con aforo real cubierto (2/2) y coordenadas propias (Sants)
        creatorId: storeId,
        title: 'Campeonato Tekken 8 en Sants',
        description: 'Torneo presencial 1v1 en tienda colaboradora. Cupo completo.',
        category: 'LEISURE',
        subcategory: 'ARCADE',
        modality: 'ORGANIZED',
        status: 'FULL',
        location: {
            type: 'Point',
            coordinates: [2.13684, 41.37562],
            addressName: 'Carrer de Sants 180, 08028, Barcelona, Cataluña',
            isStoreLocation: true
        },
        schedule: {
            startTime: new Date(Date.now() + 10 * DAY_MS), // +10 días
            endTime: new Date(Date.now() + 10 * DAY_MS + 4 * HOUR_MS)
        },
        capacity: {
            minParticipants: 2,
            maxParticipants: 2
        },
        pricing: {
            price: 6.0,
            prizeInfo: 'Mando Arcade Stick personalizado para el campeón'
        },
        participants: [
            {
                userId: marcId,
                name: 'Marc R.',
                joinedAt: new Date()
            },
            {
                userId: lauraId ?? storeId,
                name: lauraId ? 'Laura S.' : 'Goblin Games Store',
                joinedAt: new Date()
            }
        ]
    }
];

// Crea reportes de ejemplo relacionados con las cuentas y actividades generadas.
export const getSeedReports = (reporterId: string, activityId: string, reportedUserId?: string): Partial<IReport>[] => [
    {
        reporterId: reporterId,
        targetType: 'ACTIVITY',
        targetId: activityId,
        reason: 'SPAM',
        description: 'Evento publicado de forma duplicada varias veces en el mismo día.',
        status: 'PENDING'
    },
    {
        reporterId: reporterId,
        targetType: 'USER',
        targetId: reportedUserId ?? reporterId,
        reason: 'INAPPROPRIATE',
        description: 'Comportamiento inadecuado en el chat del grupo.',
        status: 'REVIEWED',
        adminNotes: 'En revisión por el equipo de soporte.'
    }
];

export const getSeedCategories = (): { name: string; slug: string; subcategories: { name: string; slug: string }[] }[] => [
    {
        name: 'Deportes',
        slug: 'SPORT',
        subcategories: [
            { name: 'Baloncesto', slug: 'BASKETBALL' },
            { name: 'Running', slug: 'RUNNING' }
        ]
    },
    {
        name: 'Ocio',
        slug: 'LEISURE',
        subcategories: [
            { name: 'Arcade', slug: 'ARCADE' },
            { name: 'Juegos de mesa y TCG', slug: 'TCG_BOARDGAMES' }
        ]
    }
];
