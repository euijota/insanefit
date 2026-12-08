import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StudentPortal } from './StudentPortal'

const fixture = vi.hoisted(() => ({
  currentUser: { id: 'aluno-teste' },
  portal: {
    student: { id: 'cadastro-teste', studentUserId: 'aluno-teste', name: 'Aluno Teste' },
    workout: [],
    sessions: [],
  },
  from: vi.fn(),
}))

vi.mock('../../lib/supabase', () => ({ supabase: { from: fixture.from } }))
vi.mock('../../context/appContextStore', () => ({
  useAuthContext: () => ({ currentUser: fixture.currentUser }),
  useTrainerContext: () => ({ studentPortal: fixture.portal, doneSessions: [] }),
  useTimerPortalContext: () => ({}),
  useBillingCoachContext: () => ({ coachProfile: { displayName: 'Personal Teste', title: '' } }),
  useWorkoutContext: () => ({}),
  useMetaContext: () => ({
    weekDays: [],
    getExerciseDisplayName: (name: string) => name,
    getStudentTrainingLevel: () => 'Iniciante',
    getStudentWorkoutType: () => 'Força',
  }),
}))

describe('histórico sincronizado no portal do aluno', () => {
  beforeEach(() => {
    window.localStorage.clear()
    fixture.currentUser.id = 'aluno-teste'
    fixture.from.mockReset()
  })
  afterEach(cleanup)

  it('mostra o registro salvo no Progresso de um navegador sem histórico local', async () => {
    const limit = vi.fn().mockResolvedValue({
      data: [{
        id: 'serie-teste', exercise_key: 'agachamento', exercise_name: 'Agachamento Teste',
        step_id: 'work-1', step_label: 'Série 1', routine_day: 'A',
        load: 42.5, reps: 8, completed_at: new Date().toISOString(),
      }],
      error: null,
    })
    const eq = vi.fn(() => ({ order: () => ({ limit }) }))
    fixture.from.mockReturnValue({ select: () => ({ eq }) })

    render(<StudentPortal />)
    fireEvent.click(screen.getByRole('button', { name: /Meu progresso/i }))
    expect(await screen.findByText(/42\.5kg × 8/)).toBeInTheDocument()
    expect(fixture.from).toHaveBeenCalledWith('student_set_logs')
    expect(eq).toHaveBeenCalledWith('student_id', 'cadastro-teste')
    expect(JSON.parse(localStorage.getItem('insanefit-series-history') ?? 'null')).toEqual({})
  })

  it('não consulta o histórico de outro aluno logado com uma conta diferente', async () => {
    fixture.currentUser.id = 'outra-conta'
    render(<StudentPortal />)
    fireEvent.click(screen.getByRole('button', { name: /Meu progresso/i }))
    await waitFor(() => expect(screen.getByText(/Registre carga e repetições/)).toBeInTheDocument())
    expect(fixture.from).not.toHaveBeenCalled()
  })
})
