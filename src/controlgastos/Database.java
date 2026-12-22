package controlgastos;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.Map;

// SQLite guarda todo en un archivo (data/gastos.db), así que no hace falta
// instalar ningún servidor. Cada petición abre su propia conexión.
public final class Database {

    private static final String DIRECTORIO_DATA = "data";
    private static final String RUTA_DB = DIRECTORIO_DATA + "/gastos.db";
    private static final String URL = "jdbc:sqlite:" + RUTA_DB;

    private Database() { }

    public static Connection conectar() throws SQLException {
        Connection c = DriverManager.getConnection(URL);
        try (Statement s = c.createStatement()) {
            s.execute("PRAGMA foreign_keys=ON"); // sin esto las FK no se aplican
        }
        return c;
    }

    // crea las tablas si no existen y siembra datos la primera vez
    public static void inicializar() {
        try {
            Files.createDirectories(Path.of(DIRECTORIO_DATA));
            Class.forName("org.sqlite.JDBC"); // carga el driver

            try (Connection c = conectar(); Statement s = c.createStatement()) {
                s.executeUpdate("""
                        CREATE TABLE IF NOT EXISTS categorias (
                            id     INTEGER PRIMARY KEY AUTOINCREMENT,
                            nombre TEXT NOT NULL UNIQUE,
                            color  TEXT NOT NULL
                        )
                        """);
                s.executeUpdate("""
                        CREATE TABLE IF NOT EXISTS gastos (
                            id           INTEGER PRIMARY KEY AUTOINCREMENT,
                            concepto     TEXT NOT NULL,
                            cantidad     REAL NOT NULL CHECK (cantidad > 0),
                            fecha        TEXT NOT NULL,
                            categoria_id INTEGER NOT NULL REFERENCES categorias(id)
                        )
                        """);
                s.executeUpdate("""
                        CREATE TABLE IF NOT EXISTS ajustes (
                            clave TEXT PRIMARY KEY,
                            valor REAL NOT NULL
                        )
                        """);
                s.executeUpdate("CREATE INDEX IF NOT EXISTS idx_gastos_fecha ON gastos(fecha)");
                s.executeUpdate("CREATE INDEX IF NOT EXISTS idx_gastos_categoria ON gastos(categoria_id)");
            }

            sembrarCategorias();
            sembrarEjemplos();
        } catch (Exception e) {
            throw new RuntimeException("No se pudo inicializar la base de datos", e);
        }
    }

    // solo si la tabla está vacía
    private static void sembrarCategorias() throws SQLException {
        String[][] categorias = {
                { "Comida",      "#ef4444" },
                { "Transporte",  "#3b82f6" },
                { "Ocio",        "#a855f7" },
                { "Hogar",       "#f97316" },
                { "Salud",       "#22c55e" },
                { "Educación",   "#eab308" },
                { "Otros",       "#94a3b8" },
        };
        try (Connection c = conectar()) {
            if (contador(c, "categorias") > 0) return;
            try (PreparedStatement ps = c.prepareStatement(
                    "INSERT INTO categorias(nombre, color) VALUES (?, ?)")) {
                for (String[] cat : categorias) {
                    ps.setString(1, cat[0]);
                    ps.setString(2, cat[1]);
                    ps.addBatch();
                }
                ps.executeBatch();
            }
        }
    }

    // unos gastos de ejemplo para que la app no se vea vacía
    private static void sembrarEjemplos() throws SQLException {
        try (Connection c = conectar()) {
            if (contador(c, "gastos") > 0) return; // si ya hay datos, no repetir

            Map<String, Integer> ids = new HashMap<>();
            try (Statement s = c.createStatement();
                 ResultSet r = s.executeQuery("SELECT id, nombre FROM categorias")) {
                while (r.next()) ids.put(r.getString("nombre"), r.getInt("id"));
            }

            Object[][] ejemplos = {
                    { "Compra semanal",       62.40, "Comida",     3 },
                    { "Gasolina",             55.00, "Transporte", 4 },
                    { "Cine con amigos",       9.50, "Ocio",       6 },
                    { "Libro de Java",        24.95, "Educación",  8 },
                    { "Pizza para cenar",     14.20, "Comida",    10 },
                    { "Abono de transporte",  25.00, "Transporte",12 },
                    { "Farmacia",              8.75, "Salud",     14 },
                    { "Camiseta",             19.99, "Otros",     15 },
                    { "Factura de la luz",    48.30, "Hogar",     17 },
                    { "Frutas y verdulería",  18.60, "Comida",    21 },
                    { "Regalo de aniversario",30.00, "Otros",     23 },
                    { "Entrada de museo",      7.00, "Ocio",      26 },
            };

            YearMonth mes = YearMonth.now();
            try (PreparedStatement ps = c.prepareStatement(
                    "INSERT INTO gastos(concepto, cantidad, fecha, categoria_id) VALUES (?, ?, ?, ?)")) {
                for (Object[] e : ejemplos) {
                    int dia = Math.min((Integer) e[3], mes.lengthOfMonth());
                    ps.setString(1, (String) e[0]);
                    ps.setDouble(2, (Double) e[1]);
                    ps.setString(3, mes.atDay(dia).toString());
                    ps.setInt(4, ids.get((String) e[2]));
                    ps.addBatch();
                }
                ps.executeBatch();
            }
        }
    }

    private static int contador(Connection c, String tabla) throws SQLException {
        try (Statement s = c.createStatement();
             ResultSet r = s.executeQuery("SELECT COUNT(*) FROM " + tabla)) {
            return r.next() ? r.getInt(1) : 0;
        }
    }
}