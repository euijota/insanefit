import { useMetaContext, useTimerPortalContext } from '../../context/appContextStore'

export function FloatingRestTimer() {
  const { formatTimer } = useMetaContext()
  const {
    restTimerSource,
    restTimerRemainingSeconds,
    restTimerTotalSeconds,
    restTimerRunning,
    restTimerDone,
    restTimerProgress,
    handleStartPauseTimer,
    handleResetTimer,
    handleAdjustTimer,
  } = useTimerPortalContext()

  const isVisible =
    restTimerRunning ||
    restTimerDone ||
    (restTimerRemainingSeconds > 0 && restTimerRemainingSeconds < restTimerTotalSeconds)

  if (!isVisible) return null

  return (
    <aside
      className={restTimerDone ? 'floating-rest-timer done' : 'floating-rest-timer'}
      role="status"
      aria-live="polite"
      aria-label="Cronômetro de descanso"
    >
      <div className="floating-rest-progress-track">
        <span className="floating-rest-progress-fill" style={{ width: `${restTimerProgress}%` }} />
      </div>

      <div className="floating-rest-body">
        <div className="floating-rest-meta">
          <strong className={restTimerDone ? 'floating-rest-time done' : 'floating-rest-time'}>
            {formatTimer(restTimerRemainingSeconds)}
          </strong>
          <span className="floating-rest-source" title={restTimerSource}>
            {restTimerDone ? 'Tempo encerrado!' : restTimerSource}
          </span>
        </div>

        <div className="floating-rest-actions">
          <button
            type="button"
            className="floating-rest-btn"
            onClick={() => handleAdjustTimer(-15)}
            aria-label="Subtrair 15 segundos"
          >
            -15s
          </button>
          <button
            type="button"
            className="floating-rest-btn primary"
            onClick={handleStartPauseTimer}
          >
            {restTimerRunning ? 'Pausar' : 'Iniciar'}
          </button>
          <button
            type="button"
            className="floating-rest-btn"
            onClick={() => handleAdjustTimer(15)}
            aria-label="Adicionar 15 segundos"
          >
            +15s
          </button>
          <button
            type="button"
            className="floating-rest-btn close"
            onClick={handleResetTimer}
            aria-label="Fechar cronometro"
            title="Zerar e fechar"
          >
            ×
          </button>
        </div>
      </div>
    </aside>
  )
}
