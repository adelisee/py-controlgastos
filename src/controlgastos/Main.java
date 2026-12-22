package controlgastos;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.awt.Desktop;
import java.io.IOException;
import java.io.OutputStream;
import java.net.BindException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.Executors;

// Arranca el servidor: sirve la carpeta web/ y la API en /api/.
// Se ejecuta desde la raíz del proyecto (ver iniciar.bat).
public class Main {

    private static final Path WEB = Path.of("web");

    public static void main(String[] args) throws Exception {
        int puerto = 8080;
        boolean abrirNavegador = true;
        for (String arg : args) {
            if (arg.startsWith("--puerto=")) puerto = Integer.parseInt(arg.substring("--puerto=".length()));
            if (arg.equals("--sin-navegador")) abrirNavegador = false;
        }

        Database.inicializar(); // crea las tablas si no existen

        HttpServer servidor;
        try {
            servidor = HttpServer.create(new InetSocketAddress(puerto), 0);
        } catch (BindException e) {
            System.err.println("El puerto " + puerto + " ya está en uso.");
            System.err.println("Prueba con otro, p. ej.:  --puerto=" + (puerto + 1));
            return;
        }

        servidor.createContext("/api/", new Api());
        servidor.createContext("/", Main::servirEstatico);
        servidor.setExecutor(Executors.newFixedThreadPool(8));
        servidor.start();

        System.out.println("================================================");
        System.out.println("   Control de Gastos  ·  servidor listo");
        System.out.println("   Abre   http://localhost:" + puerto);
        System.out.println("   Pulsa  Ctrl+C para detenerlo");
        System.out.println("================================================");

        if (abrirNavegador) {
            try {
                if (Desktop.isDesktopSupported()) {
                    Desktop.getDesktop().browse(URI.create("http://localhost:" + puerto));
                }
            } catch (Exception ignorado) {
                // si no puede abrir el navegador no pasa nada, la URL ya está arriba
            }
        }
    }

    private static void servirEstatico(HttpExchange ex) throws IOException {
        String ruta = ex.getRequestURI().getPath();
        if (ruta.equals("/")) ruta = "/index.html";
        if (ruta.contains("..")) { responderError(ex, 400); return; } // corte de seguridad

        Path archivo = WEB.resolve(ruta.substring(1)).normalize();
        if (!archivo.startsWith(WEB) || !Files.isRegularFile(archivo)) {
            responderError(ex, 404);
            return;
        }

        byte[] datos = Files.readAllBytes(archivo);
        ex.getResponseHeaders().set("Content-Type", tipoDeContenido(archivo.getFileName().toString()));
        ex.sendResponseHeaders(200, datos.length);
        try (OutputStream salida = ex.getResponseBody()) {
            salida.write(datos);
        }
    }

    private static void responderError(HttpExchange ex, int codigo) throws IOException {
        byte[] datos = ("Error " + codigo).getBytes(StandardCharsets.UTF_8);
        ex.sendResponseHeaders(codigo, datos.length);
        try (OutputStream salida = ex.getResponseBody()) { salida.write(datos); }
    }

    private static String tipoDeContenido(String nombre) {
        int punto = nombre.lastIndexOf('.');
        String ext = punto >= 0 ? nombre.substring(punto + 1) : "";
        return switch (ext) {
            case "html"          -> "text/html; charset=utf-8";
            case "css"           -> "text/css; charset=utf-8";
            case "js"            -> "text/javascript; charset=utf-8";
            case "json"          -> "application/json; charset=utf-8";
            case "svg"           -> "image/svg+xml";
            case "png"           -> "image/png";
            case "jpg", "jpeg"   -> "image/jpeg";
            case "ico"           -> "image/x-icon";
            default              -> "application/octet-stream";
        };
    }
}