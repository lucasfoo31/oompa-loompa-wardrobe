import { useEffect } from 'react'
import { forgetUnused, useBackend, useOutfits, useProfiles } from '../../data/hooks'

/** Pictures of people that were deleted, on either phone, go from this one too. */
export function useTidyPhone() {
  const backend = useBackend()
  const profiles = useProfiles(), outfits = useOutfits()
  // Only from lists that just came from the database. A saved copy may not know yet what was added.
  const people = profiles.isSuccess && profiles.isFetchedAfterMount && profiles.data.map((p) => p.bodyPhotoPath ?? '')
  const results = outfits.isSuccess && outfits.isFetchedAfterMount && outfits.data.flatMap((o) => (o.tryOns ?? []).map((t) => t.resultPath))
  const same = JSON.stringify([people, results])
  useEffect(() => {
    const tidy = async () => {
      if (people) await forgetUnused(backend, 'people/', people)
      if (results) await forgetUnused(backend, 'tryons/', results)
    }
    tidy().catch((error) => console.warn('Could not remove old pictures', error))
  }, [backend, same])
}
