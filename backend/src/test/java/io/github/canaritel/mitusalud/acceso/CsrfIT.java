package io.github.canaritel.mitusalud.acceso;

import io.github.canaritel.mitusalud.UsaBaseDeDatosDeTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;

import java.net.CookieManager;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * La protección CSRF de verdad, con un servidor real y un cliente HTTP con cookies, como la pantalla React:
 * el token llega en la cookie XSRF-TOKEN y vuelve en la cabecera X-XSRF-TOKEN.
 *
 * No usa MockMvc a propósito: with(csrf()), que usan otros tests, sustituye el almacén de tokens del
 * contexto de pruebas compartido y cambiaría lo que se prueba aquí.
 *
 * La cookie de sesión va sin "Secure" solo aquí: el cliente HTTP de Java no envía cookies Secure por http,
 * mientras que los navegadores sí lo hacen con localhost.
 *
 * Requisitos: túnel SSH abierto y "./mvnw verify -Pbd".
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "server.servlet.session.cookie.secure=false")
@UsaBaseDeDatosDeTest
class CsrfIT {

    @LocalServerPort
    private int puerto;

    @Autowired
    private CuentaPropietario cuenta;

    @Autowired
    private JdbcTemplate jdbc;

    private final CookieManager cookies = new CookieManager();
    private final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies).build();

    @BeforeEach
    void sinNadaDeAcceso() {
        jdbc.update("DELETE FROM spring_session");
        jdbc.update("DELETE FROM one_time_tokens");
        jdbc.update("DELETE FROM user_credentials");
        jdbc.update("DELETE FROM owner_account");
        jdbc.update("DELETE FROM user_entities");
    }

    @Test
    void elTokenDeLaCookieSoloValeSiVuelveEnLaCabecera() throws Exception {
        // La primera respuesta, aunque sea un 401, ya trae la cookie: se carga en cada petición.
        assertThat(get("/api/v1/sesion")).isEqualTo(401);
        String token = tokenCsrf();

        assertThat(post("/webauthn/authenticate/options", token, null)).isEqualTo(200);
        assertThat(post("/webauthn/authenticate/options", null, null)).isEqualTo(403);
        assertThat(post("/webauthn/authenticate/options", "otro-valor", null)).isEqualTo(403);
    }

    @Test
    void elTokenSeRenuevaAlEntrarYAlSalir() throws Exception {
        get("/api/v1/sesion");
        String antes = tokenCsrf();

        // Entrar con el enlace: la misma respuesta trae ya un token nuevo, y el anterior deja de valer.
        String enlace = "token=" + URLEncoder.encode(cuenta.primerAcceso(), StandardCharsets.UTF_8);
        assertThat(post("/login/ott", antes, enlace)).isEqualTo(204);
        String despuesDeEntrar = tokenCsrf();
        assertThat(despuesDeEntrar).isNotEqualTo(antes);
        assertThat(post("/webauthn/register/options", antes, null)).isEqualTo(403);
        assertThat(post("/webauthn/register/options", despuesDeEntrar, null)).isEqualTo(200);

        // Salir: el token se borra y la siguiente respuesta trae otro.
        assertThat(post("/logout", despuesDeEntrar, null)).isEqualTo(204);
        get("/api/v1/sesion");
        assertThat(tokenCsrf()).isNotEqualTo(despuesDeEntrar);
    }

    private int get(String ruta) throws Exception {
        return http.send(peticion(ruta).GET().build(), HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    // POST con el token en la cabecera (si no es null) y un formulario (si no es null).
    private int post(String ruta, String token, String formulario) throws Exception {
        HttpRequest.Builder peticion = peticion(ruta).POST(formulario == null
                ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(formulario));
        if (formulario != null) {
            peticion.header("Content-Type", "application/x-www-form-urlencoded");
        }
        if (token != null) {
            peticion.header("X-XSRF-TOKEN", token);
        }
        return http.send(peticion.build(), HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    // El valor actual de la cookie XSRF-TOKEN, como lo leería la pantalla.
    private String tokenCsrf() {
        return cookies.getCookieStore().get(URI.create("http://localhost:" + puerto)).stream()
                .filter(cookie -> cookie.getName().equals("XSRF-TOKEN"))
                // Lambda y no HttpCookie::getValue: evita el aviso de nulos de VS Code (guía, sección 10).
                .map(cookie -> cookie.getValue())
                .findFirst().orElseThrow();
    }

    private HttpRequest.Builder peticion(String ruta) {
        return HttpRequest.newBuilder(URI.create("http://localhost:" + puerto + ruta));
    }
}
