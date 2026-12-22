package controlgastos;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// Mini constructor de JSON para no depender de librerías externas.
// Uso: Json.obj().poner("id", 1).poner("nombre", "Ana").build()
public final class Json {

    private Json() { }

    public static Obj obj() { return new Obj(); }
    public static Arr arr() { return new Arr(); }

    // mete el texto entre comillas y con sus escapes
    public static String texto(String s) {
        if (s == null) return "null";
        StringBuilder b = new StringBuilder(s.length() + 2).append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"'  -> b.append("\\\"");
                case '\\' -> b.append("\\\\");
                case '\n' -> b.append("\\n");
                case '\r' -> b.append("\\r");
                case '\t' -> b.append("\\t");
                default   -> {
                    if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
                    else b.append(c);
                }
            }
        }
        return b.append('"').toString();
    }

    // { ... } mantiene el orden en que metes las claves
    public static final class Obj {
        private final Map<String, String> partes = new LinkedHashMap<>();

        public Obj poner(String clave, String valor)  { partes.put(clave, texto(valor)); return this; }
        public Obj poner(String clave, Number valor)  { partes.put(clave, String.valueOf(valor)); return this; }
        public Obj poner(String clave, boolean valor) { partes.put(clave, String.valueOf(valor)); return this; }
        public Obj poner(String clave, Obj valor)     { partes.put(clave, valor.build()); return this; }
        public Obj poner(String clave, Arr valor)     { partes.put(clave, valor.build()); return this; }

        public String build() {
            StringBuilder b = new StringBuilder("{");
            for (Map.Entry<String, String> e : partes.entrySet()) {
                if (b.length() > 1) b.append(',');
                b.append(texto(e.getKey())).append(':').append(e.getValue());
            }
            return b.append('}').toString();
        }
    }

    // lista [ ... ]
    public static final class Arr {
        private final List<String> elementos = new ArrayList<>();

        public Arr adicionar(String valor)  { elementos.add(texto(valor)); return this; }
        public Arr adicionar(Number valor)  { elementos.add(String.valueOf(valor)); return this; }
        public Arr adicionar(boolean valor) { elementos.add(String.valueOf(valor)); return this; }
        public Arr adicionar(Obj valor)     { elementos.add(valor.build()); return this; }

        public String build() { return "[" + String.join(",", elementos) + "]"; }
    }
}