package io.github.canaritel.mitusalud.acceso;

import java.time.Instant;

/**
 * Una passkey en la pantalla "Mis passkeys". id es el que se usa para eliminarla
 * (DELETE /webauthn/register/{id}); ultimoUso es null si nunca se ha usado para entrar.
 */
public record PasskeySalida(String id, String etiqueta, Instant creada, Instant ultimoUso) {
}
