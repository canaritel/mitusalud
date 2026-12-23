import { useCallback, useEffect, useState } from 'react'

// Lo que devuelve la API de cada tipo, escrito a mano mientras la API sea pequeña.
// observadoEn llega en UTC como texto ISO, por ejemplo "2026-09-26T14:00:00Z".
export type Peso = { id: string; observadoEn: string; kilos: number }
export type Agua = { id: string; observadoEn: string; mililitros: number }
export type Energia = { id: string; observadoEn: string; nivel: number; nota: string | null }
export type Passkey = { id: string; etiqueta: string; creada: string; ultimoUso: string | null }

// --- Token CSRF ---
// El backend lo envía en la cookie XSRF-TOKEN (legible a propósito) y lo espera de vuelta en la cabecera
// X-XSRF-TOKEN en todo lo que modifica datos. Se lee justo antes de cada envío: cambia al entrar y al salir.
function tokenCsrf(): string | undefined {
  const cookie = document.cookie.split('; ').find((c) => c.startsWith('XSRF-TOKEN='))
  return cookie ? decodeURIComponent(cookie.slice('XSRF-TOKEN='.length)) : undefined
}

// Cualquier respuesta del backend trae la cookie. Si aún no la hay (primera visita, recién salido), se pide.
// Recibe la misma señal de cancelación que el envío: el límite de tiempo cubre también esta petición.
async function asegurarTokenCsrf(senal?: AbortSignal | null): Promise<string> {
  if (!tokenCsrf()) await fetch('/api/v1/sesion', { signal: senal })
  const token = tokenCsrf()
  if (!token) throw new Error('No se ha podido obtener el token CSRF')
  return token
}

// POST (o el método que se indique) con el token CSRF en la cabecera.
export async function enviar(ruta: string, opciones: RequestInit = {}): Promise<Response> {
  const token = await asegurarTokenCsrf(opciones.signal)
  return fetch(ruta, { method: 'POST', ...opciones, headers: { ...opciones.headers, 'X-XSRF-TOKEN': token } })
}

// ¿Hay una sesión abierta con passkey? 204 sí, 401 no. Cualquier otra respuesta (403, 500) o no poder
// conectar es un error: no se confunde con una sesión caducada.
export async function comprobarSesion(): Promise<'abierta' | 'cerrada' | 'error'> {
  try {
    const estado = (await fetch('/api/v1/sesion')).status
    if (estado === 204) return 'abierta'
    return estado === 401 ? 'cerrada' : 'error'
  } catch {
    return 'error'
  }
}

// --- Listas ---

// Estado de una petición: cargando, con datos, sin sesión (401) o con otro error.
export type Resultado<T> =
  | { estado: 'cargando' }
  | { estado: 'ok'; datos: T[] }
  | { estado: 'sin-sesion' }
  | { estado: 'error' }

// Pide una lista a la API cuando "activo" es true (con la sesión abierta).
// Devuelve su estado y una función para volver a pedirla.
export function useGet<T>(ruta: string, activo = true): [Resultado<T>, () => void] {
  const [resultado, setResultado] = useState<Resultado<T>>({ estado: 'cargando' })
  // Cambiar "version" repite la petición. Mientras llega, se sigue viendo la lista anterior.
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!activo) return
    // Al volver a entrar, un "sin sesión" de antes ya no vale: se espera a la respuesta nueva.
    setResultado((anterior) => (anterior.estado === 'sin-sesion' ? { estado: 'cargando' } : anterior))
    // Si el componente desaparece antes de que llegue la respuesta (o React repite el efecto
    // en desarrollo), la respuesta se ignora en vez de pintarse donde ya no toca.
    let ignorar = false

    async function pedir(): Promise<Resultado<T>> {
      const respuesta = await fetch(ruta)
      if (respuesta.status === 401) return { estado: 'sin-sesion' }
      // fetch solo falla si no hay conexión: un 403, 404 o 500 hay que comprobarlo a mano.
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`)
      return { estado: 'ok', datos: (await respuesta.json()) as T[] }
    }

    pedir()
      .then((nuevo) => {
        if (!ignorar) setResultado(nuevo)
      })
      .catch(() => {
        if (!ignorar) setResultado({ estado: 'error' })
      })

    return () => {
      ignorar = true
    }
  }, [ruta, version, activo])

  const recargar = useCallback(() => setVersion((v) => v + 1), [])
  return [resultado, recargar]
}

// --- Registro de agua ---

// Una operación de registro de agua. Su clave y sus datos se fijan al crearla y no cambian al reintentar.
export type OperacionAgua = { clave: string; observadoEn: string; mililitros: number }

// Cómo acabó un envío:
// - 'confirmado': el servidor lo ha guardado (201).
// - 'sin-confirmar': no se sabe si llegó (sin conexión, sin respuesta a tiempo o error 5xx). Se puede
//   reintentar con la misma clave y los mismos datos: el servidor no lo guardará dos veces.
// - 'sin-sesion': la sesión no está abierta (401). No se guardó; tras entrar se reintenta igual.
// - 'rechazado': el servidor lo rechazó (400, 403, 422). Reenviar lo mismo daría el mismo error.
export type Envio = 'confirmado' | 'sin-confirmar' | 'sin-sesion' | 'rechazado'

export async function registrarAgua(operacion: OperacionAgua): Promise<Envio> {
  try {
    const respuesta = await enviar('/api/v1/agua', {
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': operacion.clave },
      body: JSON.stringify({ observadoEn: operacion.observadoEn, mililitros: operacion.mililitros }),
      // Sin respuesta en 10 s se deja de esperar, para que la pantalla no se quede bloqueada.
      signal: AbortSignal.timeout(10_000),
    })
    if (respuesta.ok) return 'confirmado'
    if (respuesta.status === 401) return 'sin-sesion'
    return respuesta.status >= 500 ? 'sin-confirmar' : 'rechazado'
  } catch {
    // Sin conexión o sin respuesta a tiempo: puede que el servidor lo guardara y se perdiera la respuesta.
    return 'sin-confirmar'
  }
}
