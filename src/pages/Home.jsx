import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import Logo from '../components/Logo'

export default function Home({ session }) {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [nickname, setNickname] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  async function join(e) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    // Players don't need an account. We sign them in as an anonymous "guest",
    // which still gives them a user id so RLS can protect their data.
    if (!session) {
      const { error } = await supabase.auth.signInAnonymously()
      if (error) {
        setLoading(false)
        return setError(errorText(error) + ' (Is "Allow anonymous sign-ins" turned on in Supabase?)')
      }
    }

    const { data, error } = await supabase.rpc('join_game', {
      p_code: code.trim(),
      p_nickname: nickname.trim(),
    })

    setLoading(false)
    if (error) return setError(errorText(error))
    navigate(`/play/${data.game_id}`)
  }

  return (
    <div className="page narrow">
      <div className="brand">
        <Logo />
        <h1>Quiz Battle</h1>
        <p className="muted">Live quizzes. Fastest correct answer wins.</p>
      </div>

      <form className="card" onSubmit={join}>
        <input
          className="code-input"
          inputMode="numeric"
          placeholder="Game code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          required
        />
        <input
          placeholder="Your nickname"
          maxLength={20}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          required
        />
        <button className="big" disabled={loading || code.length !== 6 || !nickname.trim()}>
          {loading ? 'Joining…' : 'Join game'}
        </button>
        {error && <p className="error">{error}</p>}
      </form>

      <p className="center muted">
        Want to run a quiz? <Link to="/host">Host a game →</Link>
      </p>
    </div>
  )
}
