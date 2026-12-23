import { useEffect, useState } from 'react'
import { eliminarPasskey, registrarPasskey } from './acceso'
import { useGet, type Passkey } from './api'

const formatoFecha = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' })
const fecha = (texto: string | null) => (texto ? formatoFecha.format(new Date(texto)) : 'nunca')

// Tus passkeys: añadir otra y eliminar una. Eliminar cierra todas las sesiones, también esta,
// y no se puede eliminar la última (lo garantiza el backend).
export function MisPasskeys({ alPerderSesion }: { alPerderSesion: () => void }) {
  const [lista, recargar] = useGet<Passkey>('/api/v1/passkeys')
  const [etiqueta, setEtiqueta] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [mensaje, setMensaje] = useState<string | null>(null)

  useEffect(() => {
    if (lista.estado === 'sin-sesion') alPerderSesion()
  }, [lista, alPerderSesion])

  async function anadir() {
    setOcupado(true)
    const resultado = await registrarPasskey(etiqueta)
    setOcupado(false)
    if (resultado === 'hecho') {
      setEtiqueta('')
      setMensaje('Passkey añadida.')
      recargar()
    } else {
      setMensaje(resultado === 'cancelado' ? 'Cancelado. Puedes volver a intentarlo.' : 'No se ha podido añadir.')
    }
  }

  async function eliminar(passkey: Passkey) {
    if (!confirm(`¿Eliminar «${passkey.etiqueta}»? Se cerrarán todas las sesiones, también esta, y tendrás que volver a entrar.`)) {
      return
    }
    const estado = await eliminarPasskey(passkey.id)
    if (estado === 204 || estado === 401) alPerderSesion()
    else setMensaje(estado === 409 ? 'No puedes eliminar tu última passkey.' : 'No se ha podido eliminar.')
  }

  return (
    <section>
      <h2>Mis passkeys</h2>
      {lista.estado === 'cargando' && <p>Cargando…</p>}
      {lista.estado === 'error' && <p className="error">No se ha podido cargar la lista.</p>}
      {lista.estado === 'ok' && (
        <ul>
          {lista.datos.map((passkey) => (
            <li key={passkey.id}>
              <span>
                <strong>{passkey.etiqueta}</strong>
                <br />
                <small>
                  creada {fecha(passkey.creada)} · último uso {fecha(passkey.ultimoUso)}
                </small>
              </span>
              <button type="button" onClick={() => void eliminar(passkey)}>
                Eliminar
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="acciones"
        onSubmit={(evento) => {
          evento.preventDefault()
          void anadir()
        }}
      >
        <input
          placeholder="Nombre de la nueva passkey"
          aria-label="Nombre de la nueva passkey"
          value={etiqueta}
          onChange={(evento) => setEtiqueta(evento.target.value)}
        />
        <button type="submit" disabled={ocupado || etiqueta.trim() === ''}>
          Añadir passkey
        </button>
      </form>
      {mensaje && <p>{mensaje}</p>}
    </section>
  )
}
