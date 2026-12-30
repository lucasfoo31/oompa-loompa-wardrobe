// Test helper: just enough of a phone's storage and pictures to run the real worker and the real saving code.
type Request = { result?: unknown; error?: unknown; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void; onblocked?: () => void }
type Data = Map<string, Map<string, unknown>>

export class FakeStorage {
  data: Data | null = null
  /** Set to make opening hang for ever, as Safari sometimes does. */
  stuck = false
  connections = new Set<{ onversionchange?: () => void; close(): void }>()
  private later(r: Request, work: () => unknown) { queueMicrotask(() => { try { r.result = work(); r.onsuccess?.() } catch (e) { r.error = e; r.onerror?.() } }); return r }

  open() {
    const r: Request = {}
    if (this.stuck) return r
    queueMicrotask(() => {
      const fresh = !this.data, data = (this.data ??= new Map())
      const store = (name: string) => { const rows = data.get(name)!; return {
        get: (k: string) => this.later({}, () => structuredClone(rows.get(k))), getAll: () => this.later({}, () => [...rows.values()]), getAllKeys: () => this.later({}, () => [...rows.keys()]),
        put: (v: unknown, k: string) => this.later({}, () => { if (!open) throw new Error('closed'); rows.set(k, structuredClone(v)) }), delete: (k: string) => this.later({}, () => rows.delete(k)),
      } }
      let open = true
      const db = { onversionchange: undefined as (() => void) | undefined, createObjectStore: (n: string) => data.set(n, new Map()), transaction: () => { if (!open) throw new Error('closed'); return { objectStore: store } }, close: () => { open = false; this.connections.delete(db) } }
      this.connections.add(db)
      r.result = db
      if (fresh) r.onupgradeneeded?.()
      r.onsuccess?.()
    })
    return r
  }
  deleteDatabase() {
    const r: Request = {}
    queueMicrotask(() => {
      for (const c of [...this.connections]) c.onversionchange?.()
      if (this.connections.size) return r.onblocked?.() // like a real phone, it waits until everyone has let go
      this.data = null
      r.onsuccess?.()
    })
    return r
  }
  rows = (shelf: string) => this.data?.get(shelf) ?? new Map<string, unknown>()
}

type Drawn = { data: Uint8ClampedArray; width: number; height: number }
const pictures = new Map<number, Drawn>()
/** A photo the fake phone can read. Its size in bytes is its name, because blobs are copied when saved. */
export function photoBlob(picture: Drawn): Blob { const n = pictures.size + 100; pictures.set(n, picture); return new Blob(['x'.repeat(n)]) }

export function fakePictures() {
  return {
    createImageBitmap: async (b: Blob) => { const p = pictures.get(b?.size); if (!p) throw new Error('The source image could not be decoded.'); return { ...p, close() {} } },
    ImageData: class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} },
    OffscreenCanvas: class {
      private p: Drawn = { data: new Uint8ClampedArray(), width: 0, height: 0 }
      getContext() { return { drawImage: (b: Drawn) => { this.p = b }, getImageData: () => ({ data: this.p.data.slice(), width: this.p.width, height: this.p.height }), putImageData: (d: Drawn) => { this.p = d } } }
      convertToBlob = async () => photoBlob(this.p)
    },
  }
}
