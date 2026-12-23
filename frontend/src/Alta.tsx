import { useEffect, useRef, useState } from 'react'
import { registrarPasskey, usarEnlace, webauthnDisponible } from './acceso'

type Estado = 'abriendo' | 'enlace-no-valido' | 'nombre' | 'registrando' | 'cancelado' | 'fallo' | 'hecho'

// /acceso#token=...: el enlace que imprime el comando "acceso primero" o "acceso recuperar".
// Abre la sesión de alta (solo sirve para registrar la passkey, 10 minutos) y registra la passkey.
export function Alta({ alTerminar }: { alTerminar: () => void }) {
  // El token se lee una vez. Va tras "#", que el navegador no envía al servidor.
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token'))
  const [estado, setEstado] = useState<Estado>('abriendo')
  const [etiqueta, setEtiqueta] = useState('')
  // El enlace es de un solo uso: React repite los efectos en desarrollo, y un segundo uso lo daría por no válido.
  const usado = useRef(false)

  useEffect(() => {
    // Se borra de la barra de direcciones para que no quede en el historial.
    history.replaceState(null, '', '/acceso')
    if (usado.current) return
    usado.current = true
    if (!token) {
      setEstado('enlace-no-valido')
      return
    }
    usarEnlace(token).then((vale) => setEstado(vale ? 'nombre' : 'enlace-no-valido'))
  }, [token])

  async function crear() {
    setEstado('registrando')
    setEstado(await registrarPasskey(etiqueta))
  }

  return (
    <main>
      <h1>
        mitusalud <small>alta de passkey</small>
      </h1>
      {estado === 'abriendo' && <p>Comprobando el enlace…</p>}
      {estado === 'enlace-no-valido' && (
        <p className="error">
          El enlace no es válido o ha caducado. Genera otro en el servidor con "acceso primero" o "acceso recuperar".
        </p>
      )}
      {!webauthnDisponible() && estado !== 'enlace-no-valido' && (
        <p className="error">Este navegador no admite passkeys. Usa una versión actual de Edge, Chrome o Firefox.</p>
      )}
      {['nombre', 'registrando', 'cancelado', 'fallo'].includes(estado) && webauthnDisponible() && (
        <form
          className="acciones"
          onSubmit={(evento) => {
            evento.preventDefault()
            void crear()
          }}
        >
          <input
            placeholder="Nombre de la passkey (p. ej. Portátil)"
            aria-label="Nombre de la passkey"
            value={etiqueta}
            onChange={(evento) => setEtiqueta(evento.target.value)}
          />
          <button type="submit" disabled={estado === 'registrando' || etiqueta.trim() === ''}>
            Crear passkey
          </button>
        </form>
      )}
      {estado === 'cancelado' && <p>Cancelado. Puedes volver a intentarlo mientras el enlace siga vigente (10 minutos).</p>}
      {estado === 'fallo' && <p className="error">No se ha podido crear. Si han pasado más de 10 minutos, genera otro enlace.</p>}
      {estado === 'hecho' && (
        <>
          <p>Passkey creada. Ya puedes entrar con ella.</p>
          <button type="button" onClick={alTerminar}>
            Ir a mitusalud
          </button>
        </>
      )}
    </main>
  )
}
