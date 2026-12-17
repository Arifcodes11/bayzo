package com.bayzo.notify;

/**
 * Minimal JSON helpers (Java 11, no dependencies): string escaping for
 * request bodies and tolerant extraction of a string field from responses.
 * Not a general-purpose parser; enough for the Resend/Gemini payloads.
 */
final class Json {

    private Json() {
    }

    /** Escape a string for embedding inside a JSON string literal. */
    static String escape(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder out = new StringBuilder(value.length() + 16);
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"':
                    out.append("\\\"");
                    break;
                case '\\':
                    out.append("\\\\");
                    break;
                case '\n':
                    out.append("\\n");
                    break;
                case '\r':
                    out.append("\\r");
                    break;
                case '\t':
                    out.append("\\t");
                    break;
                case '\b':
                    out.append("\\b");
                    break;
                case '\f':
                    out.append("\\f");
                    break;
                default:
                    if (c < 0x20) {
                        out.append(String.format("\\u%04x", (int) c));
                    } else {
                        out.append(c);
                    }
            }
        }
        return out.toString();
    }

    /**
     * Extract the first string value for {@code "field": "..."} in a JSON
     * document, unescaping standard JSON escapes. Returns null if absent.
     */
    static String extractString(String json, String field) {
        if (json == null) {
            return null;
        }
        String needle = "\"" + field + "\"";
        int from = 0;
        while (true) {
            int keyAt = json.indexOf(needle, from);
            if (keyAt < 0) {
                return null;
            }
            int colon = json.indexOf(':', keyAt + needle.length());
            if (colon < 0) {
                return null;
            }
            int i = colon + 1;
            while (i < json.length() && Character.isWhitespace(json.charAt(i))) {
                i++;
            }
            if (i >= json.length() || json.charAt(i) != '"') {
                from = keyAt + needle.length();
                continue;
            }
            StringBuilder out = new StringBuilder();
            i++; // opening quote
            while (i < json.length()) {
                char c = json.charAt(i);
                if (c == '"') {
                    return out.toString();
                }
                if (c == '\\' && i + 1 < json.length()) {
                    char esc = json.charAt(i + 1);
                    switch (esc) {
                        case 'n':
                            out.append('\n');
                            i += 2;
                            break;
                        case 'r':
                            out.append('\r');
                            i += 2;
                            break;
                        case 't':
                            out.append('\t');
                            i += 2;
                            break;
                        case 'b':
                            out.append('\b');
                            i += 2;
                            break;
                        case 'f':
                            out.append('\f');
                            i += 2;
                            break;
                        case 'u':
                            if (i + 5 < json.length()) {
                                try {
                                    out.append((char) Integer.parseInt(
                                            json.substring(i + 2, i + 6), 16));
                                } catch (NumberFormatException ignored) {
                                    // skip malformed escape
                                }
                                i += 6;
                            } else {
                                i = json.length();
                            }
                            break;
                        default:
                            out.append(esc);
                            i += 2;
                            break;
                    }
                } else {
                    out.append(c);
                    i++;
                }
            }
            return out.length() == 0 ? null : out.toString();
        }
    }
}
