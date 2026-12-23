import { useState } from 'react'
import { entrar, webauthnDisponible } from './acceso'

// Aviso para entrar con passkey: aparece cuando no hay sesión o ha caducado (401).
// Entrar se hace dentro de la página, sin recargarla: lo que había en memoria (operaciones de agua
// pendientes) sigue ahí después.
export function Entrar({ alEntrar }: { alEntrar: () => void }) {
  const [estado, setEstado] = useState<'listo' | 'entrando' | 'cancelado' | 'fallo'>('listo')

  if (!webauthnDisponible()) {
    return <p className="error">Este navegador no admite passkeys. Usa una versión actual de Edge, Chrome o Firefox.</p>
  }

  async function pulsar() {
    setEstado('entrando')
    const resultado = await entrar()
    if (resultado === 'hecho') alEntrar()
    else setEstado(resultado)
  }

  return (
    <section className="aviso-sesion">
      <p>Tu sesión no está abierta o ha caducado.</p>
      <button type="button" onClick={pulsar} disabled={estado === 'entrando'}>
        Entrar con passkey
      </button>
      {estado === 'cancelado' && <p>Cancelado. Puedes volver a intentarlo.</p>}
      {estado === 'fallo' && <p className="error">No se ha podido entrar con esa passkey.</p>}
    </section>
  )
}
