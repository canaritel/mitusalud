import { enviar } from './api'

// Entrar, registrar passkeys, usar el enlace de alta y salir (docs/STACK.md, "Identidad").
// Las ceremonias de WebAuthn las hace el navegador (Windows Hello, el móvil...). Las opciones que envía
// Spring y la respuesta que espera van en JSON con base64url; las funciones nativas parse...FromJSON y
// toJSON hacen esa conversión. Los cuerpos son los mismos que usan las páginas estándar de Spring.

export type Ceremonia = 'hecho' | 'cancelado' | 'fallo'

// Navegadores actuales. Si faltan estas funciones, la pantalla lo dice en vez de fallar a medias.
export function webauthnDisponible(): boolean {
  return typeof PublicKeyCredential !== 'undefined'
    && typeof PublicKeyCredential.parseCreationOptionsFromJSON === 'function'
    && typeof PublicKeyCredential.parseRequestOptionsFromJSON === 'function'
}

// Cancelar Windows Hello (o no responder a tiempo) llega como NotAllowedError: no es un fallo del servidor.
function esCancelacion(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError')
}

const JSON_ = { 'Content-Type': 'application/json' }

// Entrar con passkey: el backend da un reto, el navegador lo firma y el backend abre la sesión.
export async function entrar(): Promise<Ceremonia> {
  try {
    const respuestaOpciones = await enviar('/webauthn/authenticate/options')
    if (!respuestaOpciones.ok) return 'fallo'
    const opciones = PublicKeyCredential.parseRequestOptionsFromJSON(await respuestaOpciones.json())
    const credencial = (await navigator.credentials.get({ publicKey: opciones })) as PublicKeyCredential | null
    if (!credencial) return 'cancelado'
    const json = credencial.toJSON() as AuthenticationResponseJSON
    const respuesta = await enviar('/login/webauthn', {
      headers: JSON_,
      body: JSON.stringify({
        id: json.id,
        rawId: json.rawId,
        response: {
          authenticatorData: json.response.authenticatorData,
          clientDataJSON: json.response.clientDataJSON,
          signature: json.response.signature,
          userHandle: json.response.userHandle,
        },
        credType: json.type,
        clientExtensionResults: json.clientExtensionResults,
        authenticatorAttachment: json.authenticatorAttachment,
      }),
    })
    const datos = await respuesta.json().catch(() => null)
    return respuesta.ok && datos?.authenticated ? 'hecho' : 'fallo'
  } catch (error) {
    return esCancelacion(error) ? 'cancelado' : 'fallo'
  }
}

// Registrar una passkey: con la sesión de alta (la primera) o con la sesión abierta (otra más).
export async function registrarPasskey(etiqueta: string): Promise<Ceremonia> {
  try {
    const respuestaOpciones = await enviar('/webauthn/register/options')
    if (!respuestaOpciones.ok) return 'fallo'
    const opciones = PublicKeyCredential.parseCreationOptionsFromJSON(await respuestaOpciones.json())
    const credencial = (await navigator.credentials.create({ publicKey: opciones })) as PublicKeyCredential | null
    if (!credencial) return 'cancelado'
    const json = credencial.toJSON() as RegistrationResponseJSON
    const respuesta = await enviar('/webauthn/register', {
      headers: JSON_,
      body: JSON.stringify({
        publicKey: {
          credential: {
            id: json.id,
            rawId: json.rawId,
            response: {
              attestationObject: json.response.attestationObject,
              clientDataJSON: json.response.clientDataJSON,
              transports: json.response.transports ?? [],
            },
            type: json.type,
            clientExtensionResults: json.clientExtensionResults,
            authenticatorAttachment: json.authenticatorAttachment,
          },
          label: etiqueta,
        },
      }),
    })
    const datos = await respuesta.json().catch(() => null)
    return respuesta.ok && datos?.success ? 'hecho' : 'fallo'
  } catch (error) {
    return esCancelacion(error) ? 'cancelado' : 'fallo'
  }
}

// Usar el enlace de alta: abre una sesión que solo sirve para registrar la passkey. 204 si el enlace vale.
export async function usarEnlace(token: string): Promise<boolean> {
  try {
    const respuesta = await enviar('/login/ott', { body: new URLSearchParams({ token }) })
    return respuesta.status === 204
  } catch {
    return false
  }
}

// Eliminar una passkey: 204 hecho (y se cierran todas las sesiones), 409 es la última.
export async function eliminarPasskey(id: string): Promise<number> {
  return (await enviar(`/webauthn/register/${encodeURIComponent(id)}`, { method: 'DELETE' })).status
}

// Salir: true solo si el backend confirma el cierre (204). Un error o no poder conectar no es un cierre.
export async function salir(): Promise<boolean> {
  try {
    return (await enviar('/logout')).status === 204
  } catch {
    return false
  }
}
