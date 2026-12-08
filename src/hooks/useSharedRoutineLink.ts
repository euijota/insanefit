import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import type { LibraryExercise } from '../data/exerciseLibrary'
import type { StudentPortalData } from '../types/trainer'
import { loadExerciseDataset } from '../utils/exerciseUtils'
import {
  SharedRoutineError,
  buildGuestPortalFromSharedWorkout,
  decodeSharedWorkoutInput,
  extractShareTokenFromWindowLocation,
  type DecodedSharedWorkout,
} from '../utils/routineShareCodec'

type DecodedRoutineState = {
  token: string
  routine: DecodedSharedWorkout | null
  portal: StudentPortalData | null
  error: string
}

export type UseSharedRoutineLinkResult = {
  isSharedRoutineUrlActive: boolean
  sharedRoutineLoading: boolean
  sharedRoutineError: string
  sharedRoutine: DecodedSharedWorkout | null
  sharedRoutinePortal: StudentPortalData | null
  exitSharedRoutine: () => void
  openSharedRoutineToken: (token: string) => void
}

export const useSharedRoutineLink = (
  selectedDay: string,
  setMergedExerciseLibrary?: Dispatch<SetStateAction<LibraryExercise[]>>,
): UseSharedRoutineLinkResult => {
  const [activeToken, setActiveToken] = useState<string | null>(() =>
    extractShareTokenFromWindowLocation(),
  )
  const [decodedState, setDecodedState] = useState<DecodedRoutineState>({
    token: '',
    routine: null,
    portal: null,
    error: '',
  })

  useEffect(() => {
    if (typeof window === 'undefined') return

    const syncFromLocation = () => {
      setActiveToken(extractShareTokenFromWindowLocation())
    }

    window.addEventListener('hashchange', syncFromLocation)
    window.addEventListener('popstate', syncFromLocation)
    return () => {
      window.removeEventListener('hashchange', syncFromLocation)
      window.removeEventListener('popstate', syncFromLocation)
    }
  }, [])

  useEffect(() => {
    if (!activeToken) return

    let cancelled = false

    const decodeCurrentToken = async () => {
      try {
        const hydrated = await loadExerciseDataset()
        if (!cancelled && setMergedExerciseLibrary) {
          setMergedExerciseLibrary(hydrated)
        }

        const decoded = await decodeSharedWorkoutInput(activeToken)
        if (cancelled) return

        const guestPortal = buildGuestPortalFromSharedWorkout(decoded, selectedDay)
        setDecodedState({
          token: activeToken,
          routine: decoded,
          portal: guestPortal,
          error: '',
        })
      } catch (err) {
        if (cancelled) return
        const message =
          err instanceof SharedRoutineError
            ? err.message
            : 'Nao foi possivel abrir o link de treino compartilhado.'
        setDecodedState({
          token: activeToken,
          routine: null,
          portal: null,
          error: message,
        })
      }
    }

    void decodeCurrentToken()

    return () => {
      cancelled = true
    }
  }, [activeToken, selectedDay, setMergedExerciseLibrary])

  const exitSharedRoutine = useCallback(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search)
      searchParams.delete('r')
      const nextSearch = searchParams.toString()
      const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`
      window.history.replaceState(null, '', cleanUrl)
    }
    setActiveToken(null)
  }, [])

  const openSharedRoutineToken = useCallback((token: string) => {
    if (typeof window !== 'undefined') {
      window.location.hash = `r=${token}`
    }
    setActiveToken(token)
  }, [])

  const isResolvedForActive = Boolean(activeToken && decodedState.token === activeToken)
  const sharedRoutineLoading = Boolean(activeToken && !isResolvedForActive)
  const sharedRoutine = isResolvedForActive ? decodedState.routine : null
  const sharedRoutinePortal = isResolvedForActive ? decodedState.portal : null
  const sharedRoutineError = isResolvedForActive ? decodedState.error : ''

  return {
    isSharedRoutineUrlActive: Boolean(activeToken),
    sharedRoutineLoading,
    sharedRoutineError,
    sharedRoutine,
    sharedRoutinePortal,
    exitSharedRoutine,
    openSharedRoutineToken,
  }
}
