# 💶 Control de Gastos

Aplicación web personal para controlar los gastos del día a día, con resumen mensual y gráficos. Proyecto de portfolio hecho con: **Java, SQL, HTML5, CSS3 y JavaScript** sin frameworks ni librerías de interfaz.

## ✨ Características

- Alta, edición, listado y borrado de gastos, con validación en cliente y en servidor.
- Resumen mensual: total gastado, número de gastos y media por gasto, con barra de **presupuesto** que cambia de color al acercarse al límite, comparativa ▲/▼ frente al mes anterior y **presupuesto editable** desde la propia interfaz (botón ✎), guardado en la base de datos.
- Gráfico de dona por categoría y barras día a día, dibujados con **SVG a mano** (nada de Chart.js): tooltips flotantes, animaciones y filtro al hacer clic en una categoría.
- Búsqueda instantánea por concepto, filtros por categoría, navegación por meses y agrupación de la lista por días («Hoy», «Ayer»…).
- Aviso de confirmación propio al borrar y **deshacer** el borrado desde el aviso flotante (*toast*).
- Base de datos **SQLite**: un único fichero, sin instalar nada. La primera vez se rellena con datos de ejemplo.
- Interfaz *responsive* con estética de papel: tipografías Space Grotesk + JetBrains Mono, sombras duras y detalles tipo rotulador.

## 🧱 Tecnologías

| Capa         | Tecnología                                                                 |
|--------------|----------------------------------------------------------------------------|
| Backend      | Java servidor HTTP integrado (`com.sun.net.httpserver`) + JDBC          |
| Base de datos| SQLite (`sqlite-jdbc`), único fichero `data/gastos.db`                    |
| Frontend     | HTML5 + CSS3 + JavaScript vanilla                                         |
| Gráficos     | SVG generado desde JavaScript                                             |

## 🚀 Cómo ejecutarlo

Requisitos: **JDK 17 o superior** (probado con JDK 26). No hace falta Maven ni Node.

**Opción rápida:** doble clic en `iniciar.bat` (compilar y arrancar) y abrir <http://localhost:8080>.

**A mano (PowerShell):**

```powershell
$src = Get-ChildItem src\controlgastos\*.java | ForEach-Object { $_.FullName }
javac -encoding UTF-8 -cp lib\sqlite-jdbc-3.55.0.0.jar -d out $src
java --enable-native-access=ALL-UNNAMED -cp "out;lib\sqlite-jdbc-3.55.0.0.jar" controlgastos.Main
```

## 📁 Estructura del proyecto

```
ControlGastos/
├── iniciar.bat              ← compila y arranca todo
├── lib/                     ← sqlite-jdbc (única dependencia)
├── src/controlgastos/
│   ├── Main.java            ← arranca el servidor y sirve la carpeta web/
│   ├── Api.java             ← endpoints REST de /api/*
│   ├── Database.java        ← conexión SQLite, tablas y datos de ejemplo
│   └── Json.java            ← minigenerador de JSON
├── web/
│   ├── index.html
│   ├── css/style.css
│   └── js/app.js
└── data/gastos.db           ← se crea solo en el primer arranque
```

## 🔌 API

| Método | Ruta                                  | Qué hace                                        |
|--------|---------------------------------------|-------------------------------------------------|
| GET    | `/api/categorias`                     | Lista las categorías                            |
| GET    | `/api/gastos?mes=AAAA-MM&categoria=id`| Gastos del mes, con filtro opcional de categoría |
| POST   | `/api/gastos`                         | Crea un gasto (cuerpo `application/x-www-form-urlencoded`) |
| PUT    | `/api/gastos/{id}`                    | Actualiza un gasto (mismos campos que el POST) |
| DELETE | `/api/gastos/{id}`                    | Borra un gasto                                  |
| GET    | `/api/resumen?mes=AAAA-MM`            | Totales, reparto por categoría y gasto día a día |
| GET    | `/api/presupuesto`                    | Presupuesto mensual guardado (500 € por defecto) |
| PUT    | `/api/presupuesto`                    | Cambia el presupuesto (campo `presupuesto`)      |

## 🗄️ Base de datos

- `categorias` (id, nombre, color), `gastos` (id, concepto, cantidad, fecha, categoria_id con clave externa) y `ajustes` (clave, valor), donde se guarda el presupuesto mensual.
- En el primer arranque se insertan 7 categorías y 12 gastos de ejemplo para poder ver los gráficos funcionando; a partir de ahí los datos son tuyos.
- Para empezar de cero, borra `data/gastos.db` y reinicia.

## 💡 Ideas en progreso

- [ ] Exportar los gastos a CSV.
- [ ] Gastos recurrentes (suscripciones, alquiler…).
- [ ] Autenticación de usuarios y despliegue en un servidor.
- [ ] Presupuestos distintos por categoría.
