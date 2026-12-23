package io.github.canaritel.mitusalud.acceso;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Lo que la pantalla necesita del acceso y Spring no ofrece como API. Como todo /api/**, solo responde
 * a una sesión abierta con passkey del propietario (ConfiguracionSeguridad).
 */
@RestController
@RequestMapping("/api/v1")
class AccesoController {

    private final CuentaPropietario cuenta;

    AccesoController(CuentaPropietario cuenta) {
        this.cuenta = cuenta;
    }

    // GET /api/v1/sesion: 204 si la sesión está abierta, 401 si no. Cualquier respuesta trae además
    // la cookie del token CSRF, así que la pantalla lo usa también para obtenerla antes de enviar nada.
    @GetMapping("/sesion")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void sesion() {
    }

    // GET /api/v1/passkeys: para "Mis passkeys". Eliminar sigue siendo DELETE /webauthn/register/{id}.
    @GetMapping("/passkeys")
    List<PasskeySalida> passkeys() {
        return cuenta.listarPasskeys();
    }
}
