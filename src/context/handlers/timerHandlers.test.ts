import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { FormEvent } from 'react'
import { createTimerHandlers } from './timerHandlers'

const createStateHarness = (initial: {
  running?: boolean
  remaining?: number
  total?: number
  endAtMs?: number | null
  input?: string
} = {}) => {
  let running = initial.running ?? false
  let remaining = initial.remaining ?? 60
  let total = initial.total ?? 60
  let endAtMs: number | null = initial.endAtMs ?? null
  let input = initial.input ?? '60s'
  let source = 'Descanso livre'
  let done = false
  let syncMessage = ''

  const resolve = <T>(next: T | ((prev: T) => T), current: T): T =>
    typeof next === 'function' ? (next as (prev: T) => T)(current) : next

  const handlers = createTimerHandlers({
    restTimerRunning: running,
    restTimerRemainingSeconds: remaining,
    restTimerTotalSeconds: total,
    restTimerEndAtMs: endAtMs,
    restTimerInput: input,
    setSyncMessage: vi.fn((v) => {
      syncMessage = resolve(v, syncMessage)
    }),
    setRestTimerTotalSeconds: vi.fn((v) => {
      total = resolve(v, total)
    }),
    setRestTimerRemainingSeconds: vi.fn((v) => {
      remaining = resolve(v, remaining)
    }),
    setRestTimerEndAtMs: vi.fn((v) => {
      endAtMs = resolve(v, endAtMs)
    }),
    setRestTimerInput: vi.fn((v) => {
      input = resolve(v, input)
    }),
    setRestTimerSource: vi.fn((v) => {
      source = resolve(v, source)
    }),
    setRestTimerDone: vi.fn((v) => {
      done = resolve(v, done)
    }),
    setRestTimerRunning: vi.fn((v) => {
      running = resolve(v, running)
    }),
  })

  return {
    handlers,
    getState: () => ({ running, remaining, total, endAtMs, input, source, done, syncMessage }),
  }
}

describe('createTimerHandlers', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-07T15:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('applies valid duration with autoStart true and sets endAtMs', () => {
    const { handlers, getState } = createStateHarness()
    handlers.applyRestTimer('90s', 'Descanso Série 1', true)

    const s = getState()
    expect(s.total).toBe(90)
    expect(s.remaining).toBe(90)
    expect(s.running).toBe(true)
    expect(s.done).toBe(false)
    expect(s.source).toBe('Descanso Série 1')
    expect(s.endAtMs).toBe(Date.now() + 90_000)
  })

  it('applies valid duration with autoStart false without setting endAtMs', () => {
    const { handlers, getState } = createStateHarness()
    handlers.applyRestTimer('1m30s', 'Manual', false)

    const s = getState()
    expect(s.total).toBe(90)
    expect(s.running).toBe(false)
    expect(s.endAtMs).toBeNull()
  })

  it('rejects invalid duration and sets syncMessage', () => {
    const { handlers, getState } = createStateHarness()
    handlers.applyRestTimer('abc', 'Manual', true)

    const s = getState()
    expect(s.syncMessage).toContain('Formato invalido')
    expect(s.running).toBe(false)
  })

  it('adjusts timer by +15s and expands totalSeconds when needed', () => {
    const { handlers, getState } = createStateHarness({
      running: true,
      remaining: 55,
      total: 60,
      endAtMs: Date.now() + 55_000,
    })

    handlers.handleAdjustTimer(15)

    const s = getState()
    expect(s.remaining).toBe(70)
    expect(s.total).toBe(70)
    expect(s.endAtMs).toBe(Date.now() + 70_000)
    expect(s.done).toBe(false)
  })

  it('adjusts timer by -15s and clamps at 0 marking done', () => {
    const { handlers, getState } = createStateHarness({
      running: true,
      remaining: 10,
      total: 60,
      endAtMs: Date.now() + 10_000,
    })

    handlers.handleAdjustTimer(-15)

    const s = getState()
    expect(s.remaining).toBe(0)
    expect(s.running).toBe(false)
    expect(s.endAtMs).toBeNull()
    expect(s.done).toBe(true)
  })

  it('pauses running timer preserving live remaining seconds and clears endAtMs', () => {
    const { handlers, getState } = createStateHarness({
      running: true,
      remaining: 60,
      total: 60,
      endAtMs: Date.now() + 42_000,
    })

    handlers.handleStartPauseTimer()

    const s = getState()
    expect(s.running).toBe(false)
    expect(s.remaining).toBe(42)
    expect(s.endAtMs).toBeNull()
  })

  it('starts paused timer from totalSeconds when remaining is 0', () => {
    const { handlers, getState } = createStateHarness({
      running: false,
      remaining: 0,
      total: 75,
      endAtMs: null,
    })

    handlers.handleStartPauseTimer()

    const s = getState()
    expect(s.running).toBe(true)
    expect(s.remaining).toBe(75)
    expect(s.endAtMs).toBe(Date.now() + 75_000)
  })

  it('resets timer back to totalSeconds and stops running', () => {
    const { handlers, getState } = createStateHarness({
      running: true,
      remaining: 20,
      total: 90,
      endAtMs: Date.now() + 20_000,
    })

    handlers.handleResetTimer()

    const s = getState()
    expect(s.running).toBe(false)
    expect(s.remaining).toBe(90)
    expect(s.endAtMs).toBeNull()
    expect(s.done).toBe(false)
  })

  it('applies manual timer on form submit', () => {
    const { handlers, getState } = createStateHarness({ input: '02:00' })
    const preventDefault = vi.fn()
    handlers.handleApplyManualTimer({ preventDefault } as unknown as FormEvent<HTMLFormElement>)

    expect(preventDefault).toHaveBeenCalledTimes(1)
    const s = getState()
    expect(s.total).toBe(120)
    expect(s.running).toBe(true)
  })
})
