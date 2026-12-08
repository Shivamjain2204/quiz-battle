import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import Logo from '../components/Logo'

export default function HostLogin() {
  const [mode, setMode] = useState('login') // 'login' | 'signup'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [message, setMessage] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setMessage(null)

    if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({ email, password })
      if (error) setError(errorText(error))
      else if (!data.session) setMessage('Check your email to confirm your account, then log in.')
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setError(errorText(error))
    }
    setLoading(false)
  }

  return (
    <div className="page narrow">
      <div className="brand">
        <Logo />
        <h1>{mode === 'login' ? 'Host login' : 'Create host account'}</h1>
        <p className="muted">Hosts need an account to create quizzes. Players don't.</p>
      </div>

      <form className="card" onSubmit={submit}>
        <input type="email" placeholder="Email" value={email}
          onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Password (min 6 characters)" minLength={6}
          value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="big" disabled={loading}>
          {loading ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Sign up'}
        </button>
        {error && <p className="error">{error}</p>}
        {message && <p className="success">{message}</p>}
        <button type="button" className="link"
          onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(null); setMessage(null) }}>
          {mode === 'login' ? "No account? Sign up" : 'Already have an account? Log in'}
        </button>
      </form>

      <p className="center muted"><Link to="/">← Join a game instead</Link></p>
    </div>
  )
}
