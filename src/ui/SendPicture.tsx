import { useEffect, useState } from 'react'

/** Hands a picture and the words that go with it to another app, through the phone's own share menu. The picture has to be
 *  ready before the tap, because a phone only opens that menu straight from one. */
export function SendPicture({ file, words, label, onSent, primary = true }: {
  file: File | null; words: string; label: string; onSent?: () => void; primary?: boolean
}) {
  const [byHand, setByHand] = useState(false)
  async function send() {
    if (!file) return
    const what = { files: [file], text: words }
    if (!navigator.canShare?.(what)) return setByHand(true)
    // Not every app takes the words along with a picture, so they can be pasted too.
    navigator.clipboard?.writeText(words).catch(() => {})
    try {
      await navigator.share(what)
      onSent?.()
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setByHand(true) // closing the menu is no problem
    }
  }
  return (
    <>
      <button className={primary ? 'primary' : undefined} disabled={!file} onClick={() => void send()}>{file ? label : 'Getting the picture ready…'}</button>
      {byHand && file && <ByHand file={file} words={words} />}
    </>
  )
}

/** For a computer, or a phone that cannot share pictures. */
function ByHand({ file, words }: { file: File; words: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const made = URL.createObjectURL(file)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [file])
  return (
    <div className="tryon-hand" role="status">
      <p>This device can't send it by itself. Save the picture, open the app you want, and paste the words below.</p>
      <a className="button" href={url} download={file.name}>Save the picture</a>
      <textarea readOnly rows={5} aria-label="What to ask" value={words} onFocus={(e) => e.target.select()} />
    </div>
  )
}
