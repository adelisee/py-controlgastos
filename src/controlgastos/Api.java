package controlgastos;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;

import java.io.IOException;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

// Atiende todo lo que empieza por /api/ y responde en JSON.
// Rutas: categorias, gastos (GET/POST/PUT/DELETE), resumen y presupuesto.
public class Api implements HttpHandler {

    @Override
    public void handle(HttpExchange ex) throws IOException {
        String ruta = ex.getRequestURI().getPath();
        String metodo = ex.getRequestMethod();
        try {
            if (metodo.equals("GET") && ruta.equals("/api/categorias")) {
                responder(ex, 200, categorias());
            } else if (metodo.equals("GET") && ruta.equals("/api/gastos")) {
                responder(ex, 200, listarGastos(ex));
            } else if (metodo.equals("POST") && ruta.equals("/api/gastos")) {
                responder(ex, 200, crearGasto(ex));
            } else if (metodo.equals("PUT") && ruta.startsWith("/api/gastos/")) {
                responder(ex, 200, actualizarGasto(ex, ruta.substring("/api/gastos/".length())));
            } else if (metodo.equals("DELETE") && ruta.startsWith("/api/gastos/")) {
                responder(ex, 200, borrarGasto(ruta.substring("/api/gastos/".length())));
            } else if (metodo.equals("GET") && ruta.equals("/api/resumen")) {
                responder(ex, 200, resumen(ex));
            } else if (metodo.equals("GET") && ruta.equals("/api/presupuesto")) {
                responder(ex, 200, obtenerPresupuesto());
            } else if (metodo.equals("PUT") && ruta.equals("/api/presupuesto")) {
                responder(ex, 200, guardarPresupuesto(ex));
            } else {
                responder(ex, 404, error("Recurso no encontrado"));
            }
        } catch (Exception e) {
            responder(ex, 500, error("Error interno: " + e.getMessage()));
        }
    }

    // --- endpoints

    private String categorias() throws SQLException {
        Json.Arr lista = Json.arr();
        try (Connection c = Database.conectar();
             Statement s = c.createStatement();
             ResultSet r = s.executeQuery("SELECT id, nombre, color FROM categorias ORDER BY nombre")) {
            while (r.next()) {
                lista.adicionar(Json.obj()
                        .poner("id", r.getInt("id"))
                        .poner("nombre", r.getString("nombre"))
                        .poner("color", r.getString("color")));
            }
        }
        return lista.build();
    }

    private String listarGastos(HttpExchange ex) throws Exception {
        Map<String, String> q = params(ex);
        StringBuilder sql = new StringBuilder(
                "SELECT g.id, g.concepto, g.cantidad, g.fecha, g.categoria_id, " +
                "c.nombre AS categoria, c.color " +
                "FROM gastos g JOIN categorias c ON c.id = g.categoria_id WHERE 1 = 1");
        List<Object> args = new ArrayList<>();

        String mes = q.getOrDefault("mes", "");
        String categoria = q.getOrDefault("categoria", "");
        if (!mes.isBlank())      { sql.append(" AND g.fecha LIKE ?");       args.add(mes + "-%"); }
        if (!categoria.isBlank()){ sql.append(" AND g.categoria_id = ?");   args.add(Integer.parseInt(categoria)); }
        sql.append(" ORDER BY g.fecha DESC, g.id DESC");

        Json.Arr lista = Json.arr();
        try (Connection c = Database.conectar();
             PreparedStatement ps = c.prepareStatement(sql.toString())) {
            for (int i = 0; i < args.size(); i++) ps.setObject(i + 1, args.get(i));
            try (ResultSet r = ps.executeQuery()) {
                while (r.next()) {
                    lista.adicionar(Json.obj()
                            .poner("id", r.getInt("id"))
                            .poner("concepto", r.getString("concepto"))
                            .poner("cantidad", r.getDouble("cantidad"))
                            .poner("fecha", r.getString("fecha"))
                            .poner("categoria_id", r.getInt("categoria_id"))
                            .poner("categoria", r.getString("categoria"))
                            .poner("color", r.getString("color")));
                }
            }
        }
        return lista.build();
    }

    // TODO: validar que la categoría exista antes de insertar (ahora da error feo)
    private String crearGasto(HttpExchange ex) throws Exception {
        Map<String, String> campos =
                formulario(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));

        String concepto       = campos.getOrDefault("concepto", "").trim();
        String cantidadTexto = campos.getOrDefault("cantidad", "").trim().replace(',', '.');
        String categoriaTexto= campos.getOrDefault("categoria_id", "").trim();
        String fecha         = campos.getOrDefault("fecha", "").trim();

        if (concepto.isEmpty()) return error("El concepto no puede estar vacío");

        double cantidad;
        try { cantidad = Double.parseDouble(cantidadTexto); }
        catch (NumberFormatException e) { return error("La cantidad no es un número válido"); }
        if (cantidad <= 0) return error("La cantidad debe ser mayor que 0");

        int categoriaId;
        try { categoriaId = Integer.parseInt(categoriaTexto); }
        catch (NumberFormatException e) { return error("Falta la categoría"); }

        if (fecha.isEmpty()) fecha = LocalDate.now().toString();

        try (Connection c = Database.conectar();
             PreparedStatement ps = c.prepareStatement(
                     "INSERT INTO gastos(concepto, cantidad, fecha, categoria_id) VALUES (?, ?, ?, ?)",
                     Statement.RETURN_GENERATED_KEYS)) {
            ps.setString(1, concepto);
            ps.setDouble(2, cantidad);
            ps.setString(3, fecha);
            ps.setInt(4, categoriaId);
            ps.executeUpdate();
            try (ResultSet r = ps.getGeneratedKeys()) {
                long id = r.next() ? r.getLong(1) : -1;
                return Json.obj().poner("ok", true).poner("id", id).build();
            }
        } catch (SQLException e) {
            return error("No se pudo guardar el gasto (¿la categoría existe?)");
        }
    }

    private String actualizarGasto(HttpExchange ex, String idTexto) throws Exception {
        long id;
        try { id = Long.parseLong(idTexto); }
        catch (NumberFormatException e) { return error("Id no válido"); }

        Map<String, String> campos =
                formulario(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));

        String concepto        = campos.getOrDefault("concepto", "").trim();
        String cantidadTexto  = campos.getOrDefault("cantidad", "").trim().replace(',', '.');
        String categoriaTexto = campos.getOrDefault("categoria_id", "").trim();
        String fecha           = campos.getOrDefault("fecha", "").trim();

        if (concepto.isEmpty()) return error("El concepto no puede estar vacío");

        double cantidad;
        try { cantidad = Double.parseDouble(cantidadTexto); }
        catch (NumberFormatException e) { return error("La cantidad no es un número válido"); }
        if (cantidad <= 0) return error("La cantidad debe ser mayor que 0");

        int categoriaId;
        try { categoriaId = Integer.parseInt(categoriaTexto); }
        catch (NumberFormatException e) { return error("Falta la categoría"); }

        if (fecha.isEmpty()) fecha = LocalDate.now().toString();

        try (Connection c = Database.conectar();
             PreparedStatement ps = c.prepareStatement(
                     "UPDATE gastos SET concepto = ?, cantidad = ?, fecha = ?, categoria_id = ? WHERE id = ?")) {
            ps.setString(1, concepto);
            ps.setDouble(2, cantidad);
            ps.setString(3, fecha);
            ps.setInt(4, categoriaId);
            ps.setLong(5, id);
            return Json.obj().poner("ok", ps.executeUpdate() > 0).build();
        } catch (SQLException e) {
            return error("No se pudo actualizar el gasto");
        }
    }

    private String borrarGasto(String idTexto) {
        long id;
        try { id = Long.parseLong(idTexto); }
        catch (NumberFormatException e) { return error("Id no válido"); }
        try (Connection c = Database.conectar();
             PreparedStatement ps = c.prepareStatement("DELETE FROM gastos WHERE id = ?")) {
            ps.setLong(1, id);
            return Json.obj().poner("ok", ps.executeUpdate() > 0).build();
        } catch (SQLException e) {
            return error("No se pudo eliminar el gasto");
        }
    }

    private String resumen(HttpExchange ex) throws Exception {
        Map<String, String> q = params(ex);
        String mes = q.getOrDefault("mes", "");
        if (mes.isBlank()) mes = YearMonth.now().toString();
        String patron = mes + "-%";

        double total = 0;
        int numero = 0;
        double mayorGasto = 0;
        String mayorConcepto = "";
        Json.Arr porCategoria = Json.arr();
        Json.Arr porDia = Json.arr();

        try (Connection c = Database.conectar()) {
            // total y nº de gastos del mes
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT COALESCE(SUM(cantidad), 0), COUNT(*) FROM gastos WHERE fecha LIKE ?")) {
                ps.setString(1, patron);
                try (ResultSet r = ps.executeQuery()) {
                    if (r.next()) { total = r2(r.getDouble(1)); numero = r.getInt(2); }
                }
            }
            // por categoría, para la dona
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT c.id, c.nombre, c.color, SUM(g.cantidad) AS total " +
                    "FROM gastos g JOIN categorias c ON c.id = g.categoria_id " +
                    "WHERE g.fecha LIKE ? GROUP BY c.id, c.nombre, c.color ORDER BY total DESC")) {
                ps.setString(1, patron);
                try (ResultSet r = ps.executeQuery()) {
                    while (r.next()) {
                        porCategoria.adicionar(Json.obj()
                                .poner("id", r.getInt("id"))
                                .poner("nombre", r.getString("nombre"))
                                .poner("color", r.getString("color"))
                                .poner("total", r2(r.getDouble("total"))));
                    }
                }
            }
            // el gasto más grande del mes
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT concepto, cantidad FROM gastos WHERE fecha LIKE ? " +
                    "ORDER BY cantidad DESC LIMIT 1")) {
                ps.setString(1, patron);
                try (ResultSet r = ps.executeQuery()) {
                    if (r.next()) {
                        mayorConcepto = r.getString("concepto");
                        mayorGasto = r2(r.getDouble("cantidad"));
                    }
                }
            }
            // día a día para las barras
            try (PreparedStatement ps = c.prepareStatement(
                    "SELECT fecha, SUM(cantidad) AS total FROM gastos " +
                    "WHERE fecha LIKE ? GROUP BY fecha ORDER BY fecha")) {
                ps.setString(1, patron);
                try (ResultSet r = ps.executeQuery()) {
                    while (r.next()) {
                        porDia.adicionar(Json.obj()
                                .poner("dia", r.getString("fecha"))
                                .poner("total", r2(r.getDouble("total"))));
                    }
                }
            }
        }

        return Json.obj()
                .poner("mes", mes)
                .poner("total", total)
                .poner("numero_gastos", numero)
                .poner("mayor_gasto", mayorGasto)
                .poner("mayor_concepto", mayorConcepto)
                .poner("por_categoria", porCategoria)
                .poner("por_dia", porDia)
                .build();
    }

    // lee el presupuesto guardado; si no hay ninguno, 500
    private String obtenerPresupuesto() throws SQLException {
        try (Connection c = Database.conectar();
             PreparedStatement ps = c.prepareStatement("SELECT valor FROM ajustes WHERE clave = 'presupuesto'");
             ResultSet r = ps.executeQuery()) {
            double valor = r.next() ? r2(r.getDouble(1)) : 500.0;
            return Json.obj().poner("presupuesto", valor).build();
        }
    }

    // valida y guarda (upsert en ajustes)
    private String guardarPresupuesto(HttpExchange ex) throws Exception {
        Map<String, String> campos =
                formulario(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));

        String texto = campos.getOrDefault("presupuesto", "").trim().replace(',', '.');
        double valor;
        try { valor = Double.parseDouble(texto); }
        catch (NumberFormatException e) { return error("El presupuesto no es un número válido"); }
        if (valor <= 0 || valor > 1_000_000) {
            return error("El presupuesto debe estar entre 1 € y 1.000.000 €");
        }

        try (Connection c = Database.conectar();
             PreparedStatement ps = c.prepareStatement("""
                     INSERT INTO ajustes(clave, valor) VALUES ('presupuesto', ?)
                     ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor""")) {
            ps.setDouble(1, r2(valor));
            ps.executeUpdate();
            return Json.obj().poner("ok", true).poner("presupuesto", r2(valor)).build();
        } catch (SQLException e) {
            return error("No se pudo guardar el presupuesto");
        }
    }

    // --- utilidades

    private void responder(HttpExchange ex, int codigo, String json) throws IOException {
        byte[] datos = json.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.sendResponseHeaders(codigo, datos.length);
        try (OutputStream salida = ex.getResponseBody()) {
            salida.write(datos);
        }
    }

    private String error(String mensaje) {
        return Json.obj().poner("ok", false).poner("error", mensaje).build();
    }

    // redondea a 2 decimales; si no salen cosas como 49.989999
    private double r2(double x) { return Math.round(x * 100.0) / 100.0; }

    // parsea la query string (?mes=2026-12&...)
    private Map<String, String> params(HttpExchange ex) {
        Map<String, String> m = new HashMap<>();
        String query = ex.getRequestURI().getRawQuery();
        if (query == null || query.isBlank()) return m;
        for (String par : query.split("&")) {
            int i = par.indexOf('=');
            if (i > 0) m.put(dec(par.substring(0, i)), dec(par.substring(i + 1)));
        }
        return m;
    }

    // lo mismo pero del cuerpo del form (urlencoded)
    private Map<String, String> formulario(String cuerpo) {
        Map<String, String> m = new HashMap<>();
        if (cuerpo == null || cuerpo.isBlank()) return m;
        for (String par : cuerpo.split("&")) {
            int i = par.indexOf('=');
            if (i > 0) m.put(dec(par.substring(0, i)), dec(par.substring(i + 1)));
        }
        return m;
    }

    private String dec(String s) { return URLDecoder.decode(s, StandardCharsets.UTF_8); }
}