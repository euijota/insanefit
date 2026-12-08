import { getExerciseDemoOptions } from '../data/exerciseLibrary'
import type { DemoViewerOption, ExerciseVideoAttachment } from '../types/video'

export const resolveMediaUrl = (value: string): string => {
  const raw = value.trim()
  if (!raw) return raw
  if (raw.startsWith('/media/')) return `https://wger.de${raw}`
  return raw
}

const DIRECT_MEDIA_EXTENSION_REGEX = /\.(gif|png|jpe?g|webp|avif|svg|mp4|webm|mov|m4v|ogg)$/i

/** Converte qualquer URL de vídeo confiável para um embed URL seguro (YouTube, Vimeo ou mídia direta HTTPS). */
export const toYoutubeEmbedUrl = (value: string): string | null => {
  const raw = resolveMediaUrl(value)
  if (!raw) {
    return null
  }

  // Allow safe same-origin relative media paths, rejecting protocol-relative (//) or backslash (/\) tricks.
  if (raw.startsWith('/')) {
    if (raw.startsWith('//') || raw.startsWith('/\\')) {
      return null
    }
    const cleanPath = raw.split('#')[0].split('?')[0]
    return DIRECT_MEDIA_EXTENSION_REGEX.test(cleanPath) ? raw : null
  }

  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return null
  }

  // Enforce HTTPS for all external embeds and media assets (blocks javascript:, data:, vbscript:, file:, http:).
  if (parsed.protocol !== 'https:') {
    return null
  }

  const host = parsed.hostname.toLowerCase()

  if (
    (host === 'www.youtube.com' || host === 'youtube.com' || host === 'www.youtube-nocookie.com') &&
    /^\/embed\/[a-zA-Z0-9_-]{6,}/.test(parsed.pathname)
  ) {
    return raw
  }

  if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com') {
    const videoId = parsed.searchParams.get('v')
    if (videoId && /^[a-zA-Z0-9_-]{6,}$/.test(videoId)) {
      return `https://www.youtube.com/embed/${videoId}?rel=0`
    }

    const shortsMatch = parsed.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{6,})/)
    if (shortsMatch?.[1]) {
      return `https://www.youtube.com/embed/${shortsMatch[1]}?rel=0`
    }
  }

  if (host === 'youtu.be') {
    const shortMatch = parsed.pathname.match(/^\/([a-zA-Z0-9_-]{6,})/)
    if (shortMatch?.[1]) {
      return `https://www.youtube.com/embed/${shortMatch[1]}?rel=0`
    }
  }

  if (host === 'vimeo.com' || host === 'www.vimeo.com') {
    const vimeoMatch = parsed.pathname.match(/^\/(\d+)/)
    if (vimeoMatch?.[1]) {
      return `https://player.vimeo.com/video/${vimeoMatch[1]}`
    }
  }

  if (host === 'player.vimeo.com' && /^\/video\/\d+/.test(parsed.pathname)) {
    return raw
  }

  // Non-embed external URLs are only permitted when pointing to a direct image/video file over HTTPS.
  if (DIRECT_MEDIA_EXTENSION_REGEX.test(parsed.pathname)) {
    return raw
  }

  return null
}

/** Infere o tipo de mídia pela URL (image, video, iframe). */
export const inferDemoMediaType = (urlValue: string): 'iframe' | 'video' | 'image' => {
  const normalized = urlValue.toLowerCase().split('#')[0].split('?')[0]

  if (/\.(gif|png|jpe?g|webp|avif|svg)$/i.test(normalized)) {
    return 'image'
  }

  if (/\.(mp4|webm|mov|m4v|ogg)$/i.test(normalized)) {
    return 'video'
  }

  if (/(youtube\.com|youtu\.be|vimeo\.com)/i.test(urlValue)) {
    return 'iframe'
  }

  return 'iframe'
}

/** Constrói URL de busca no Muscle & Strength. */
export const buildMuscleAndStrengthLookupUrl = (exerciseName: string, muscleGroup?: string): string => {
  const fallbackQuery = `${exerciseName} ${muscleGroup ?? ''}`.trim()
  const query =
    getExerciseDemoOptions(exerciseName, muscleGroup).find((option) => option.source === 'search')?.searchQuery ??
    fallbackQuery

  return `https://www.google.com/search?q=${encodeURIComponent(`site:muscleandstrength.com/exercises ${query}`)}`
}

/** Constrói lista de opções de demo para um exercício. */
export const buildDemoOptionsForExercise = (
  exerciseName: string,
  muscleGroup: string | undefined,
  customAttachment?: ExerciseVideoAttachment,
  fallbackGifUrl?: string,
): DemoViewerOption[] => {
  if (!customAttachment) {
    if (!fallbackGifUrl) {
      return []
    }
    return [
      {
        id: 'dataset-gif',
        label: 'Demonstração do exercício',
        searchQuery: `${exerciseName} ${muscleGroup ?? ''}`.trim(),
        embedUrl: fallbackGifUrl,
        mediaType: 'image',
        source: 'fixed',
        rawUrl: fallbackGifUrl,
      },
    ]
  }

  const rawUrl = resolveMediaUrl(customAttachment.rawUrl || customAttachment.embedUrl)
  const embedUrl = toYoutubeEmbedUrl(customAttachment.embedUrl || customAttachment.rawUrl) ?? rawUrl

  return [
    {
      id: 'custom-video',
      label: 'Video do exercicio',
      searchQuery: `${exerciseName} ${muscleGroup ?? ''}`.trim(),
      embedUrl,
      mediaType: inferDemoMediaType(rawUrl),
      source: 'custom',
      rawUrl,
      licenseLabel: customAttachment.licenseLabel,
      notes: customAttachment.notes,
    },
  ]
}
