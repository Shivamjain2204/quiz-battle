import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
// Works with the new name (PUBLISHABLE_KEY) or the old one (ANON_KEY)
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing Supabase keys. Copy .env.example to .env and add your URL and key.')
}

export const supabase = createClient(supabaseUrl, supabaseKey)

// Turn a Supabase error into a short, readable message
export function errorText(error) {
  if (!error) return null
  return error.message || 'Something went wrong'
}
