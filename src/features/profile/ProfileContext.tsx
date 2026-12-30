import { type ReactNode, createContext, useContext, useLayoutEffect, useState } from 'react'
import type { ProfileId } from '../../domain/types'
import { ProfileSetup } from './ProfileSetup'

type Profile = { active: ProfileId; defaultProfile: ProfileId; switchTo(p: ProfileId): void; setDefault(p: ProfileId): void }
const Context = createContext<Profile | null>(null)
const KEY = 'defaultProfile'

function stored(): ProfileId | null {
  const value = localStorage.getItem(KEY)
  return value === 'oompa' || value === 'loompa' ? value : null
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [defaultProfile, setDefaultState] = useState(stored)
  const [active, switchTo] = useState(defaultProfile)
  useLayoutEffect(() => {
    if (active) document.documentElement.dataset.profile = active
  }, [active])

  function setDefault(p: ProfileId) {
    localStorage.setItem(KEY, p)
    setDefaultState(p)
    switchTo(p)
  }
  if (!defaultProfile || !active) return <ProfileSetup onChoose={setDefault} />
  return <Context.Provider value={{ active, defaultProfile, switchTo, setDefault }}>{children}</Context.Provider>
}

export function useProfile(): Profile {
  const profile = useContext(Context)
  if (!profile) throw new Error('ProfileProvider is missing')
  return profile
}
