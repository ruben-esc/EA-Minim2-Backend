# AI-LOG — Integración de Keycloak (IAM)

**Fecha:** 2026-12-22  
**Repositorios afectados:** `EA_Proyecto_Backend`, `EA_Proyecto_React`, `EA_Proyecto_Backoffice_Frontend`  
**Herramienta:** Antigravity (asistente de IA en el workspace multi-repositorio)

---

## 1. Planteamiento inicial y definición de arquitectura

**Funcionalidad:** Análisis del sistema de autenticación actual y diseño de la integración de Keycloak.

**Prompt utilizado:**
> Se me plantea la siguiente implementación: *"Integrar un servei de gestió d'identitats i accessos (IAM), com ara Keycloak"*. Necesito definir qué uso darle en el proyecto y cómo implementarlo teniendo en cuenta el backend actual, React, el backoffice en Angular y la futura app móvil.

**Resultado:**
- Revisión del flujo actual en los tres repositorios (`AuthService`, `VerifyToken`, `RequireRole`, `ChatService`, `AuthContext` en React y `auth.service.ts` / `auth.interceptor.ts` / `auth.guard.ts` en Angular).
- Definición de arquitectura separando responsabilidades: **Keycloak** como fuente de verdad de identidad, sesiones, login social y roles (`USER`, `STORE_HOST`, `ADMIN`), y **MongoDB (`User`)** como perfil de dominio vinculado por `keycloakId` con aprovisionamiento Just-In-Time (JIT).

---

## 2. Alcance de la migración y plan de cambios

**Funcionalidad:** Reemplazo completo de `auth/` por Keycloak, login con Google dentro de Keycloak y sincronización de roles/bans desde el backoffice.

**Prompt utilizado:**
> Reemplacemos completamente `auth/` actual por Keycloak y configuremos Google dentro de Keycloak, implementándolo en los 3 repos y añadiendo los ficheros necesarios para arrancarlo en local. También quiero sincronizar los cambios de rol y bans desde el backoffice hacia Keycloak. Repasemos los cambios a hacer manteniendo que se apunte a local, pero pon un comentario discreto en la línea donde se tenga que poner la URL en un futuro para que sea sencillo ubicarla.

**Resultado:**
- Plan detallado fichero a fichero por repositorio antes de editar código.
- Creación de `EA_Proyecto_Backend/docker-compose.keycloak.yml` y `EA_Proyecto_Backend/keycloak/realm-export.json` con el realm `proyecto-ea`, clientes (`ea-react`, `ea-backoffice`, `ea-backend`), IdP `google` y usuarios de prueba alineados con el seed.
- Comentarios `TODO(prod)` en las variables/URLs locales de `config.ts`, `.env.example` y los ficheros `environment*.ts` de React y Backoffice.

---

## 3. Migración del Backend (`EA_Proyecto_Backend`)

**Funcionalidad:** Validación OIDC/JWKS (`RS256`), aprovisionamiento JIT, eliminación de `auth/` antiguo y sincronización con Keycloak Admin REST API.

**Prompt utilizado:**
> Implementa el reemplazo completo de `auth/` por Keycloak en el backend, eliminando contraseñas locales y el flujo manual de Google, añadiendo validación JWKS, soporte en Socket.IO, un endpoint para solicitar `STORE_HOST` y la sincronización de creación, edición, cambio de rol, bans y borrados desde el backoffice hacia la Admin API de Keycloak.

**Resultado:**
- Sustitución de dependencias (`jwks-rsa` añadida; eliminadas `google-auth-library`, `bcrypt`, `bcryptjs`, `@types/bcryptjs`, `cookie-parser`).
- Eliminación de `src/routes/Auth.ts`, `src/controllers/Auth.ts`, `src/services/AuthService.ts` y `src/utils/password.ts`.
- Creación de `src/services/KeycloakService.ts` (JWKS + JIT) y `src/services/KeycloakAdminService.ts` (Service Account `ea-backend`).
- Actualización de `models/User.ts`, `middleware/VerifyToken.ts`, `services/ChatService.ts`, `services/UserService.ts`, `controllers/User.ts`, `routes/User.ts` (`POST /users/me/store-host-request`), `middleware/Joi.ts`, `config/config.ts`, `config/swagger.ts`, `seed.ts` y `seed-data.ts`.
- Verificación con `npm run build` y `npm run lint` (0 errores).

---

## 4. Migración del frontend web (`EA_Proyecto_React`)

**Funcionalidad:** Login/registro con Keycloak (PKCE `S256`), Google SSO a través de Keycloak y solicitud de cuenta de tienda desde Preferencias.

**Prompt utilizado:**
> Migra la autenticación de `EA_Proyecto_React` a Keycloak (`keycloak-js` con PKCE), quitando el botón manual de Google, adaptando la renovación de tokens en HTTP/Socket.IO y añadiendo el formulario para solicitar cuenta de tienda (`STORE_HOST`) en Preferencias.

**Resultado:**
- Instalación de `keycloak-js` y desinstalación de `@react-oauth/google`.
- Creación de `src/services/keycloak.ts` y eliminación de `GoogleAuthButton.tsx` y `src/services/auth.service.ts`.
- Actualización de `AuthContext.tsx`, `http.ts`, `Login.tsx`, `Register.tsx`, `UserPreferences.tsx`, `user.service.ts`, `main.tsx`, `config/environment.ts`, `.env.example` y tests (`app.test.tsx`, `notifications.test.tsx`).
- Verificación con `npm run build` y `npm run lint` (0 errores).

---

## 5. Migración del backoffice (`EA_Proyecto_Backoffice_Frontend`) y cierre de verificación

**Funcionalidad:** Acceso SSO exclusivo para `ADMIN`, soporte de suspensión (`isBanned`) en el formulario de usuarios y actualización de specs.

**Prompt utilizado:**
> Revisa el estado actual de los cambios sin rehacer todo, dime qué falta en el backoffice Angular y en la verificación final, y completa solo lo pendiente.

**Resultado:**
- Añadido bloque `keycloak` en `src/environments/environment.development.ts` (usado por `ng serve` vía `angular.json`) y en `src/environments/environment.ts`, con comentarios `TODO(prod)`.
- Limpieza de tipos antiguos en `src/app/models/index.ts` y `user.model.ts`, y de import sin usar en `app.config.ts`.
- Añadido control `isBanned` en `user-form.ts`, `user-form.html` y `user-form.css` para suspender/reactivar cuentas sincronizando con Keycloak.
- Actualización de `auth.service.ts`, `auth.interceptor.ts`, `login.ts`, `login.html` y los specs (`auth.guard.spec.ts`, `auth.interceptor.spec.ts`, `auth.service.spec.ts`, `login.spec.ts`).
- Verificación: `tsc -p tsconfig.app.json --noEmit` OK, `eslint` sobre ficheros modificados OK (0 errores, 0 warnings), y búsqueda global sin restos del `auth/` antiguo.

**Observaciones de validación:**
- En el entorno de ejecución había Node.js `v20.20.2`, por lo que la ejecución de `vitest` y `ng build`/`ng test` requiere ejecutarse con Node 22+.
- Se detectó un error preexistente ajeno a esta tarea en `src/app/components/chat/chat.spec.ts` (`openActivityRoom`).

---

## 6. Validación de reglas de negocio de roles en actividades

**Funcionalidad:** Confirmar que la migración a Keycloak no alteró los permisos de creación de actividades entre `USER` y `STORE_HOST`.

**Prompt utilizado:**
> Quiero validar que `USER` puede crear actividades siempre que sean `CASUAL`, sin premio ni precio de entrada, mientras que `STORE_HOST` puede hacer actividades organizadas con entrada y premios, aunque haya un comentario desactualizado en `User.ts`.

**Resultado:**
- Comprobado en `src/services/ActivityService.ts` (`assertRolePermissions`) y `src/routes/Activity.ts` que las reglas reales coinciden exactamente y siguen intactas porque `req.user.role` se resuelve contra `USER`, `STORE_HOST` y `ADMIN`.
- Identificados dos comentarios desactualizados (`User.ts` y `summary` OpenAPI en `routes/Activity.ts`), sin modificarlos al no ser necesario para la tarea.

---

## 7. Configuración de Google OAuth y guía de pruebas

**Funcionalidad:** Configuración de `GOOGLE_CLIENT_SECRET` en `.env` y checklist de pruebas end-to-end.

**Prompt utilizado:**
> ¿Cómo va lo de añadir el `GOOGLE_CLIENT_SECRET` en `.env` y cómo puedo testear que todo funciona?

**Resultado:**
- Documentación de la redirect URI autorizada en Google Cloud Console (`http://localhost:8080/realms/proyecto-ea/broker/google/endpoint`), uso de un único `GOOGLE_CLIENT_ID` junto al secreto en `.env`, y pasos de prueba para Backend, React (login normal, Google, permisos, chat, solicitud de tienda) y Backoffice (denegación a no-`ADMIN`, login `ADMIN`, sincronización de rol y baneo).

---

## 8. Resolución de incidencia al arrancar Keycloak en `localhost:8080`

**Funcionalidad:** Diagnóstico y corrección de fallo en la importación del realm y navegación en la consola admin de Keycloak 26.

**Prompts utilizados:**
> No puedo entrar a `localhost:8080`.
>
> Entro a `localhost:8080` y no veo un realm que sea `proyecto-ea` con *Identity providers*, sino que veo *Clients* y dentro está `proyecto-ea-realm`, pero no veo *Identity providers - Google*.

**Resultado:**
- Revisión de logs de Docker: el contenedor salía con código `1` por el error `Unable to find composite realm role: uma_authorization` en `keycloak/realm-export.json`.
- Corrección de `default-roles-proyecto-ea` dejando `composites.realm: ["USER"]`, reinicio con volumen limpio (`down -v && up -d`) y verificación `HTTP 200` en `/.well-known/openid-configuration`.
- Guía de navegación para cambiar desde el realm `master` al realm `proyecto-ea` y localizar **Configure → Identity providers → Google**.

---

## 9. Documentación para GitHub (cards en Gherkin)

**Funcionalidad:** Redacción de las cards de seguimiento para cada repositorio en formato Gherkin en castellano.

**Prompt utilizado:**
> Redáctame las cards estilo Gherkin en castellano para subir a GitHub, separando una card por repositorio porque los tengo en repos independientes, y dime si conviene incluir la parte de "Notas técnicas".

**Resultado:**
- Redacción de 3 cards autocontenidas (`EA_Proyecto_Backend`, `EA_Proyecto_React` y `EA_Proyecto_Backoffice_Frontend`) con historia de usuario, escenarios Gherkin y notas técnicas.