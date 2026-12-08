import type { Dispatch, FormEvent, SetStateAction } from 'react'
import { parseDurationToSeconds } from '../../utils/timerUtils'

type TimerHandlerDeps = {
  restTimerRunning: boolean
  restTimerRemainingSeconds: number
  restTimerTotalSeconds: number
  restTimerEndAtMs: number | null
  restTimerInput: string
  setSyncMessage: Dispatch<SetStateAction<string>>
  setRestTimerTotalSeconds: Dispatch<SetStateAction<number>>
  setRestTimerRemainingSeconds: Dispatch<SetStateAction<number>>
  setRestTimerEndAtMs: Dispatch<SetStateAction<number | null>>
  setRestTimerInput: Dispatch<SetStateAction<string>>
  setRestTimerSource: Dispatch<SetStateAction<string>>
  setRestTimerDone: Dispatch<SetStateAction<boolean>>
  setRestTimerRunning: Dispatch<SetStateAction<boolean>>
}

const getLiveRemainingSeconds = (
  running: boolean,
  endAtMs: number | null,
  fallbackRemaining: number,
): number => {
  if (running && endAtMs !== null) {
    return Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000))
  }
  return fallbackRemaining
}

export const createTimerHandlers = ({
  restTimerRunning,
  restTimerRemainingSeconds,
  restTimerTotalSeconds,
  restTimerEndAtMs,
  restTimerInput,
  setSyncMessage,
  setRestTimerTotalSeconds,
  setRestTimerRemainingSeconds,
  setRestTimerEndAtMs,
  setRestTimerInput,
  setRestTimerSource,
  setRestTimerDone,
  setRestTimerRunning,
}: TimerHandlerDeps) => {
  const applyRestTimer = (rawValue: string, source: string, autoStart: boolean) => {
    const parsedSeconds = parseDurationToSeconds(rawValue)
    if (!parsedSeconds || parsedSeconds <= 0) {
      setSyncMessage('Formato invalido. Use 60s, 1m30s ou 02:00.')
      return
    }
    setRestTimerTotalSeconds(parsedSeconds)
    setRestTimerRemainingSeconds(parsedSeconds)
    setRestTimerInput(rawValue.trim())
    setRestTimerSource(source)
    setRestTimerDone(false)
    setRestTimerEndAtMs(autoStart ? Date.now() + parsedSeconds * 1000 : null)
    setRestTimerRunning(autoStart)
  }

  const handleStartPauseTimer = () => {
    if (restTimerRunning) {
      const remaining = getLiveRemainingSeconds(true, restTimerEndAtMs, restTimerRemainingSeconds)
      setRestTimerRemainingSeconds(remaining)
      setRestTimerEndAtMs(null)
      setRestTimerRunning(false)
      return
    }
    const base = restTimerRemainingSeconds === 0 ? restTimerTotalSeconds : restTimerRemainingSeconds
    setRestTimerRemainingSeconds(base)
    setRestTimerDone(false)
    setRestTimerEndAtMs(Date.now() + base * 1000)
    setRestTimerRunning(true)
  }

  const handleResetTimer = () => {
    setRestTimerRunning(false)
    setRestTimerEndAtMs(null)
    setRestTimerRemainingSeconds(restTimerTotalSeconds)
    setRestTimerDone(false)
  }

  const handleAdjustTimer = (deltaSeconds: number) => {
    const currentRemaining = getLiveRemainingSeconds(
      restTimerRunning,
      restTimerEndAtMs,
      restTimerRemainingSeconds,
    )
    const nextRemaining = Math.max(0, currentRemaining + deltaSeconds)
    if (nextRemaining > restTimerTotalSeconds) {
      setRestTimerTotalSeconds(nextRemaining)
    }
    setRestTimerRemainingSeconds(nextRemaining)
    if (nextRemaining === 0) {
      setRestTimerRunning(false)
      setRestTimerEndAtMs(null)
      setRestTimerDone(true)
      return
    }
    setRestTimerDone(false)
    if (restTimerRunning) {
      setRestTimerEndAtMs(Date.now() + nextRemaining * 1000)
    }
  }

  const handleApplyManualTimer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    applyRestTimer(restTimerInput, 'Descanso manual', true)
  }

  return {
    applyRestTimer,
    handleStartPauseTimer,
    handleResetTimer,
    handleAdjustTimer,
    handleApplyManualTimer,
  }
}
