import { useCallback, useEffect, useState } from 'react'
import { salir } from './acceso'
import { Alta } from './Alta'
import { comprobarSesion, useGet, type Agua, type Energia, type Peso, type Resultado } from './api'
import { Entrar } from './Entrar'
import { MisPasskeys } from './MisPasskeys'
import { RegistroAgua } from './RegistroAgua'

// 'es-ES' decide el formato ("27 sept 2026, 10:30"); la hora sale en la zona horaria del navegador.
const formatoMomento = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' })
const formatoKilos = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function momento(observadoEn: string) {
  return formatoMomento.format(new Date(observadoEn))
}

// Mensaje de un apartado mientras carga, si falla o si está vacío. Con datos, no muestra nada.
function Aviso({ resultado }: { resultado: Resultado<unknown> }) {
  if (resultado.estado === 'cargando') return <p>Cargando…</p>
  if (resultado.estado === 'sin-sesion') return <p>Entra para ver la lista.</p>
  if (resultado.estado === 'error') return <p className="error">No se ha podido cargar la lista. Comprueba la conexión y recarga la página.</p>
  if (resultado.datos.length === 0) return <p>Todavía no hay registros.</p>
  return null
}

// El diario: las tres listas y el registro de agua. Solo pide datos con la sesión abierta (activo).
function Listas({ activo, alPerderSesion, alCambiarPendientes }: {
  activo: boolean
  alPerderSesion: () => void
  alCambiarPendientes: (cuantas: number) => void
}) {
  const [pesos] = useGet<Peso>('/api/v1/pesos', activo)
  const [agua, recargarAgua] = useGet<Agua>('/api/v1/agua', activo)
  const [energia] = useGet<Energia>('/api/v1/energia', activo)

  // Un 401 en cualquier lista: la sesión ya no está abierta.
  useEffect(() => {
    if ([pesos, agua, energia].some((resultado) => resultado.estado === 'sin-sesion')) alPerderSesion()
  }, [pesos, agua, energia, alPerderSesion])

  return (
    <>
      <section>
        <h2>Peso</h2>
        <Aviso resultado={pesos} />
        {pesos.estado === 'ok' && (
          <ul>
            {pesos.datos.map((peso) => (
              <li key={peso.id}>
                <span>{momento(peso.observadoEn)}</span>
                <strong>{formatoKilos.format(peso.kilos)} kg</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>Agua</h2>
        <RegistroAgua alConfirmar={recargarAgua} alPerderSesion={alPerderSesion} alCambiarPendientes={alCambiarPendientes} />
        <Aviso resultado={agua} />
        {agua.estado === 'ok' && (
          <ul>
            {agua.datos.map((registro) => (
              <li key={registro.id}>
                <span>{momento(registro.observadoEn)}</span>
                <strong>{registro.mililitros} ml</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2>Energía</h2>
        <Aviso resultado={energia} />
        {energia.estado === 'ok' && (
          <ul>
            {energia.datos.map((registro) => (
              <li key={registro.id}>
                <span>{momento(registro.observadoEn)}</span>
                <strong>{registro.nivel} / 5</strong>
                {/* React escapa el texto: una nota con "<" se muestra tal cual, nunca como HTML. */}
                {registro.nota && <p className="nota">{registro.nota}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

// 'error': no se ha podido comprobar (sin conexión, 403, 500...). No es lo mismo que una sesión caducada.
type Sesion = 'comprobando' | 'abierta' | 'cerrada' | 'error'

function Diario() {
  const [sesion, setSesion] = useState<Sesion>('comprobando')
  const [vista, setVista] = useState<'diario' | 'passkeys'>('diario')
  const [pendientes, setPendientes] = useState(0)
  const [errorAlSalir, setErrorAlSalir] = useState(false)
  // Cambiarla vuelve a crear el diario desde cero: al salir no quedan datos ni operaciones en memoria.
  const [generacion, setGeneracion] = useState(0)

  useEffect(() => {
    comprobarSesion().then(setSesion)
  }, [])

  const perderSesion = useCallback(() => setSesion('cerrada'), [])

  // Salir a propósito limpia la pantalla. Si hay operaciones sin confirmar, avisa antes: se perderían.
  async function pulsarSalir() {
    if (pendientes > 0 && !confirm(`Tienes ${pendientes} registro(s) de agua sin confirmar. Si sales, ya no podrás reintentarlos desde aquí. ¿Salir?`)) {
      return
    }
    setErrorAlSalir(false)
    // Si el backend no confirma el cierre, la sesión puede seguir abierta: no se presenta como cerrada.
    if (!(await salir())) {
      setErrorAlSalir(true)
      return
    }
    setGeneracion((g) => g + 1)
    setVista('diario')
    setSesion('cerrada')
  }

  return (
    <main>
      <header className="cabecera">
        <h1>
          mitusalud <small>prototipo local</small>
        </h1>
        {sesion === 'abierta' && (
          <nav>
            <button type="button" onClick={() => setVista(vista === 'diario' ? 'passkeys' : 'diario')}>
              {vista === 'diario' ? 'Mis passkeys' : 'Diario'}
            </button>
            <button type="button" onClick={() => void pulsarSalir()}>
              Salir
            </button>
          </nav>
        )}
      </header>

      {sesion === 'comprobando' && <p>Comprobando la sesión…</p>}
      {errorAlSalir && <p className="error">No se ha podido cerrar la sesión. Comprueba la conexión y vuelve a pulsar Salir.</p>}
      {sesion === 'error' && <p className="error">No se ha podido comprobar la sesión. Comprueba la conexión y recarga la página.</p>}
      {sesion === 'cerrada' && <Entrar alEntrar={() => setSesion('abierta')} />}

      {/* Sin sesión, el diario se oculta y no se puede usar, pero sigue montado: las operaciones de agua
          pendientes siguen en memoria y, tras entrar, se reintentan con su misma clave. */}
      <div hidden={sesion !== 'abierta' || vista !== 'diario'}>
        <Listas key={generacion} activo={sesion === 'abierta'} alPerderSesion={perderSesion} alCambiarPendientes={setPendientes} />
      </div>
      {sesion === 'abierta' && vista === 'passkeys' && <MisPasskeys alPerderSesion={perderSesion} />}
    </main>
  )
}

export default function App() {
  // /acceso#token=...: el enlace del comando "acceso" para registrar una passkey.
  const [enAlta, setEnAlta] = useState(() => location.pathname === '/acceso')
  if (enAlta) {
    return (
      <Alta
        alTerminar={() => {
          history.replaceState(null, '', '/')
          setEnAlta(false)
        }}
      />
    )
  }
  return <Diario />
}
