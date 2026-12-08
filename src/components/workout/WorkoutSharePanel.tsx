import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react'
import type { WorkoutDraftItem } from '../../types/workout'
import { loadExerciseDataset } from '../../utils/exerciseUtils'
import {
  SharedRoutineError,
  buildInsaneFitShareUrl,
  decodeSharedWorkoutInput,
  encodeWorkoutDraftToShareToken,
} from '../../utils/routineShareCodec'
import { normalizeWorkoutDay, normalizeWorkoutRoutine } from '../../utils/workoutProtocol'

export type WorkoutSharePanelProps = {
  studentName: string
  studentObjective: string
  studentTrainingLevel: string
  coachDisplayName: string
  workoutDraft: WorkoutDraftItem[]
  filteredDraft: WorkoutDraftItem[]
  activeDraftRoutine: string
  activeDraftRoutineLabel: string
  activeDraftDay: string
  setWorkoutDraft: Dispatch<SetStateAction<WorkoutDraftItem[]>>
  setWorkoutBuilderStep: Dispatch<SetStateAction<'biblioteca' | 'protocolo'>>
  handleUpdateRoutineLabel: (value: string) => void
  setSyncMessage: Dispatch<SetStateAction<string>>
  openSharedRoutineToken: (token: string) => void
}

export function WorkoutSharePanel({
  studentName,
  studentObjective,
  studentTrainingLevel,
  coachDisplayName,
  workoutDraft,
  filteredDraft,
  activeDraftRoutine,
  activeDraftRoutineLabel,
  activeDraftDay,
  setWorkoutDraft,
  setWorkoutBuilderStep,
  handleUpdateRoutineLabel,
  setSyncMessage,
  openSharedRoutineToken,
}: WorkoutSharePanelProps) {
  const [activeMode, setActiveMode] = useState<'closed' | 'share' | 'import'>('closed')
  const [shareScope, setShareScope] = useState<'all' | 'filtered'>('all')
  const [customTitle, setCustomTitle] = useState('')
  const [generatedToken, setGeneratedToken] = useState('')
  const [generatedUrl, setGeneratedUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [copiedFeedback, setCopiedFeedback] = useState(false)

  const [importInput, setImportInput] = useState('')
  const [importStrategy, setImportStrategy] = useState<'merge_active' | 'replace_all'>('merge_active')
  const [localFeedback, setLocalFeedback] = useState('')

  const itemsToShare = shareScope === 'filtered' && filteredDraft.length > 0 ? filteredDraft : workoutDraft
  const defaultShareTitle =
    shareScope === 'filtered' && activeDraftRoutineLabel
      ? activeDraftRoutineLabel
      : `Treino de ${studentName}`

  const handleGenerateShareLink = async (scopeOverride?: 'all' | 'filtered') => {
    const effectiveScope = scopeOverride ?? shareScope
    const sourceItems =
      effectiveScope === 'filtered' && filteredDraft.length > 0 ? filteredDraft : workoutDraft

    if (sourceItems.length === 0) {
      setLocalFeedback('Adicione ao menos 1 exercicio na ficha para gerar o link.')
      return
    }

    setBusy(true)
    setLocalFeedback('')
    setCopiedFeedback(false)

    try {
      const fallbackTitle =
        effectiveScope === 'filtered' && activeDraftRoutineLabel
          ? activeDraftRoutineLabel
          : `Treino de ${studentName}`
      const token = await encodeWorkoutDraftToShareToken(sourceItems, {
        title: customTitle.trim() || fallbackTitle,
        coachName: coachDisplayName.trim() || undefined,
        objective: studentObjective,
        trainingLevel: studentTrainingLevel,
      })
      const shareUrl = buildInsaneFitShareUrl(token)
      setGeneratedToken(token)
      setGeneratedUrl(shareUrl)
      setLocalFeedback(`Link compacto gerado (${sourceItems.length} exercicios • ${shareUrl.length} caracteres).`)
    } catch (err) {
      const msg =
        err instanceof SharedRoutineError ? err.message : 'Nao foi possivel gerar o link da ficha.'
      setLocalFeedback(msg)
    } finally {
      setBusy(false)
    }
  }

  const handleCopyUrl = async () => {
    if (!generatedUrl) return
    try {
      await navigator.clipboard.writeText(generatedUrl)
      setCopiedFeedback(true)
      setSyncMessage('Link compacto copiado! Envie no WhatsApp — abre sem precisar de login.')
    } catch {
      setLocalFeedback('Copie manualmente o link exibido no campo.')
    }
  }

  const handleNativeOrWhatsappShare = async () => {
    if (!generatedUrl) return
    const shareTitle = customTitle.trim() || defaultShareTitle
    const text = `Ficha "${shareTitle}" pronta para abrir e treinar direto no navegador:`

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareTitle, text, url: generatedUrl })
        return
      } catch {
        // User cancelled or Web Share unavailable on desktop; fallback to WhatsApp web URL
      }
    }

    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${text}\n${generatedUrl}`)}`
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer')
  }

  const handlePasteFromClipboard = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) return
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim()) {
        setImportInput(text.trim())
        setLocalFeedback('')
      }
    } catch {
      setLocalFeedback('Permissao de area de transferencia negada; cole manualmente com Ctrl+V / Toque e Colar.')
    }
  }

  const handleImportSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!importInput.trim()) {
      setLocalFeedback('Cole um link do Insane Fit ou do openGym (opengym.ch/r/#1.d....).')
      return
    }

    setBusy(true)
    setLocalFeedback('')

    try {
      await loadExerciseDataset()
      const decoded = await decodeSharedWorkoutInput(importInput)

      if (importStrategy === 'replace_all') {
        setWorkoutDraft(decoded.draftItems)
      } else {
        const targetRoutine = normalizeWorkoutRoutine(activeDraftRoutine)
        const targetDay = normalizeWorkoutDay(activeDraftDay)
        const targetLabel = activeDraftRoutineLabel.trim() || decoded.title

        const adaptedItems = decoded.draftItems.map((item) => ({
          ...item,
          routine: decoded.draftItems.some((d) => d.routine !== 'A') ? item.routine : targetRoutine,
          routineLabel:
            decoded.draftItems.some((d) => d.routine !== 'A') && item.routineLabel
              ? item.routineLabel
              : targetLabel,
          day: item.day || targetDay,
        }))

        setWorkoutDraft((current) => [...current, ...adaptedItems])
        if (!activeDraftRoutineLabel.trim() && decoded.title) {
          handleUpdateRoutineLabel(decoded.title)
        }
      }

      const originBadge = decoded.source === 'opengym' ? 'openGym (traduzido)' : 'Insane Fit'
      setSyncMessage(
        `Treino "${decoded.title}" importado via ${originBadge} (${decoded.draftItems.length} exercicios). Revise e clique em Finalizar treino.`,
      )
      setImportInput('')
      setActiveMode('closed')
      setWorkoutBuilderStep('protocolo')
    } catch (err) {
      const msg =
        err instanceof SharedRoutineError
          ? err.message
          : 'Falha ao importar link. Verifique se o endereco esta completo.'
      setLocalFeedback(msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="workout-share-bar">
      <div className="workout-share-bar-actions">
        <div className="workout-share-bar-copy">
          <strong>Ficha por Link Compacto</strong>
          <span>Zero banco • Compatível com Insane Fit e openGym</span>
        </div>
        <div className="workout-share-bar-buttons">
          <button
            type="button"
            className={activeMode === 'import' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => {
              setLocalFeedback('')
              setActiveMode((current) => (current === 'import' ? 'closed' : 'import'))
            }}
          >
            Importar link
          </button>
          <button
            type="button"
            className={activeMode === 'share' ? 'btn-primary' : 'btn-secondary'}
            disabled={workoutDraft.length === 0}
            onClick={() => {
              setLocalFeedback('')
              const nextMode = activeMode === 'share' ? 'closed' : 'share'
              setActiveMode(nextMode)
              if (nextMode === 'share') {
                void handleGenerateShareLink()
              }
            }}
          >
            Gerar link de treino
          </button>
        </div>
      </div>

      {activeMode === 'share' && (
        <div className="workout-share-drawer" role="region" aria-label="Compartilhar treino por link">
          <div className="workout-share-grid">
            <div>
              <label className="field-label" htmlFor="share-routine-title">
                Titulo exibido no link
              </label>
              <input
                id="share-routine-title"
                className="field-input"
                value={customTitle}
                onChange={(event) => setCustomTitle(event.target.value)}
                placeholder={defaultShareTitle}
                maxLength={80}
              />
            </div>

            <div>
              <label className="field-label" htmlFor="share-routine-scope">
                Escopo da ficha
              </label>
              <select
                id="share-routine-scope"
                className="field-input"
                value={shareScope}
                onChange={(event) => {
                  const next = event.target.value as 'all' | 'filtered'
                  setShareScope(next)
                  void handleGenerateShareLink(next)
                }}
              >
                <option value="all">Ficha completa ({workoutDraft.length} exercicios)</option>
                {filteredDraft.length > 0 && filteredDraft.length < workoutDraft.length && (
                  <option value="filtered">
                    Apenas filtro atual ({filteredDraft.length} exercicios)
                  </option>
                )}
              </select>
            </div>
          </div>

          <div className="workout-share-url-row">
            <input
              type="text"
              readOnly
              className="field-input"
              aria-label="Link compacto gerado"
              value={generatedUrl}
              placeholder="Clique em Atualizar link para gerar..."
              onFocus={(event) => event.currentTarget.select()}
            />
            <button
              type="button"
              className="btn-ghost"
              disabled={busy || itemsToShare.length === 0}
              onClick={() => {
                void handleGenerateShareLink()
              }}
            >
              {busy ? 'Gerando...' : 'Atualizar'}
            </button>
          </div>

          {generatedUrl && (
            <div className="workout-share-cta-row">
              <button type="button" className="btn-primary" onClick={() => void handleCopyUrl()}>
                {copiedFeedback ? 'Copiado!' : 'Copiar link'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void handleNativeOrWhatsappShare()}
              >
                Enviar no WhatsApp
              </button>
              {generatedToken && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => openSharedRoutineToken(generatedToken)}
                >
                  Testar modo aluno
                </button>
              )}
            </div>
          )}

          {localFeedback && <p className="demo-query">{localFeedback}</p>}
        </div>
      )}

      {activeMode === 'import' && (
        <form
          className="workout-share-drawer"
          onSubmit={(event) => void handleImportSubmit(event)}
          aria-label="Importar treino por link"
        >
          <div>
            <label className="field-label" htmlFor="import-routine-url">
              Cole o link do Insane Fit ou openGym (`#r=1.d....` ou `opengym.ch/r/#1.d....`)
            </label>
            <div className="workout-share-url-row">
              <input
                id="import-routine-url"
                className="field-input"
                value={importInput}
                onChange={(event) => setImportInput(event.target.value)}
                placeholder="https://opengym.ch/r/#1.d...."
                autoComplete="off"
              />
              <button type="button" className="btn-ghost" onClick={() => void handlePasteFromClipboard()}>
                Colar
              </button>
            </div>
          </div>

          <div className="workout-share-grid">
            <div>
              <label className="field-label" htmlFor="import-routine-strategy">
                Como aplicar no rascunho
              </label>
              <select
                id="import-routine-strategy"
                className="field-input"
                value={importStrategy}
                onChange={(event) =>
                  setImportStrategy(event.target.value as 'merge_active' | 'replace_all')
                }
              >
                <option value="merge_active">
                  Adicionar ao treino atual (Treino {activeDraftRoutine})
                </option>
                <option value="replace_all">Substituir rascunho inteiro pelo link</option>
              </select>
            </div>

            <div className="workout-share-cta-row align-end">
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'Decodificando...' : 'Importar exercicios'}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setActiveMode('closed')
                  setLocalFeedback('')
                }}
              >
                Cancelar
              </button>
            </div>
          </div>

          {localFeedback && <p className="demo-query">{localFeedback}</p>}
        </form>
      )}
    </div>
  )
}
