import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

// Gives you the current login session, and keeps it updated.
// session === undefined → still loading, null → logged out
export function useSession() {
  const [session, setSession] = useState(undefined)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  return session
}

// A "real" user = signed up with email. Guests (players) are anonymous.
export function isRealUser(session) {
  return !!session && !session.user.is_anonymous
}
