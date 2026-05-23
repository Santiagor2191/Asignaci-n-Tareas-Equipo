# Asignaci-n-Tareas-Equipo
# Centro de productividad

App local full stack para:

- crear usuarios por roles
- asignar tareas a empleados
- actualizar estados de avance
- generar reportes por empleado
- compartir reportes por correo o WhatsApp

## Roles demo

- Admin: `admin@empresa.com` / `admin123`
- Lider: `lider@empresa.com` / `lider123`
- Empleado: `laura@empresa.com` / `empleado123`

## Como iniciar

1. Ejecuta `npm start`
2. Abre `http://127.0.0.1:3000`
3. Inicia sesion con alguno de los accesos demo

## Estructura

- `server.js`: servidor HTTP, API, sesiones y persistencia
- `app.js`: interfaz, login y consumo de la API
- `styles.css`: estilos responsivos
- `data/app-data.json`: base de datos local en JSON

## Notas

- Los managers (`admin` y `lider`) pueden crear usuarios, tareas y reportes.
- Los empleados ven sus propias tareas y reportes, y pueden actualizar el estado de sus tareas.
- Los datos quedan guardados en archivo y sobreviven al reinicio del servidor.
- El envio por correo y WhatsApp usa enlaces listos para compartir desde la app.
