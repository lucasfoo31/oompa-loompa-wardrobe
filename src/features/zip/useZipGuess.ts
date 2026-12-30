import { useEffect, useState } from 'react'
import { useImageOrFailure } from '../../data/hooks'
import { guessZip } from './guessZip'

const LONG_SIDE = 500

function readSmall(image: HTMLImageElement) {
  const scale = Math.min(1, LONG_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.imageSmoothingQuality = 'high'
  c.drawImage(image, 0, 0, canvas.width, canvas.height)
  const pixels = c.getImageData(0, 0, canvas.width, canvas.height)
  canvas.width = canvas.height = 0
  return pixels
}

type Guess = ReturnType<typeof guessZip>

/** Where the zip on this photo most likely is, once the photo has loaded, or 'failed' with a way to try again. */
export function useZipGuess(path: string | null): { guess: Guess | 'failed' | null; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const { url, failed } = useImageOrFailure(path, attempt)
  const [found, setFound] = useState<{ url: string; guess: Guess | 'failed' } | null>(null)
  useEffect(() => {
    if (!url) return
    let current = true
    const image = new Image()
    image.onload = () => current && setFound({ url, guess: guessZip(readSmall(image)) })
    image.onerror = () => current && setFound({ url, guess: 'failed' })
    image.src = url
    return () => void (current = false)
  }, [url, attempt])
  const retry = () => {
    setFound(null)
    setAttempt((n) => n + 1)
  }
  return { guess: failed ? 'failed' : url && found?.url === url ? found.guess : null, retry }
}
