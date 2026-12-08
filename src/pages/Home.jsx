import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import { isRealUser } from '../useSession'
import Logo from '../components/Logo'
import HostAuthForm from '../components/HostAuthForm'
import CodeInput from '../components/CodeInput'
import { AVATARS, randomAvatar } from '../avatars'

export default function Home({ session }) {
  const [role, setRole] = useState(null) // null = choosing, 'player' or 'host'

  return (
    <div className="page home">
      <header className={`hero ${role ? 'hero-small' : ''}`}>
        <Logo size={role ? 44 : 64} />
        <h1 className="hero-title">Quiz <span className="grad-text">Battle</span></h1>
        {!role && <p className="muted hero-sub">Live quizzes with friends. Fastest correct answer wins.</p>}
      </header>

      {!role && <RoleChooser onPick={setRole} />}
      {role === 'player' && <PlayerPanel session={session} onBack={() => setRole(null)} />}
      {role === 'host' && <HostPanel session={session} onBack={() => setRole(null)} />}
    </div>
  )
}

// ---------- Step 1: "Who are you?" ----------
function RoleChooser({ onPick }) {
  const roles = [
    { id: 'player', icon: '🎮', title: "I'm a Player", text: 'Join a game with a code', cls: 'role-player' },
    { id: 'host', icon: '🎤', title: "I'm a Host", text: 'Create quizzes and run the game', cls: 'role-host' },
  ]
  return (
    <div className="role-grid">
      {roles.map((r, i) => (
        <button key={r.id} className={`role-card ${r.cls}`} style={{ '--i': i }} onClick={() => onPick(r.id)}>
          <span className="role-icon">{r.icon}</span>
          <span className="role-title">{r.title}</span>
          <span className="role-text">{r.text}</span>
          <span className="role-arrow">→</span>
        </button>
      ))}
    </div>
  )
}

// ---------- Step 2a: player enters the code ----------
function PlayerPanel({ session, onBack }) {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [nickname, setNickname] = useState('')
  const [avatar, setAvatar] = useState(randomAvatar)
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
      p_code: code,
      p_nickname: nickname.trim(),
      p_avatar: avatar,
    })

    setLoading(false)
    if (error) return setError(errorText(error))
    navigate(`/play/${data.game_id}`)
  }

  return (
    <form className="card panel role-player-panel" onSubmit={join}>
      <button type="button" className="back-btn" onClick={onBack}>← Back</button>
      <h2>Enter game code</h2>
      <p className="muted small">Ask the host for the 6-digit code on their screen.</p>

      <CodeInput value={code} onChange={setCode} autoFocus />

      <div className="name-row">
        <span className="avatar-preview" key={avatar}>{avatar}</span>
        <input
          placeholder="Your nickname"
          maxLength={20}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          required
        />
      </div>

      <p className="muted small picker-label">Pick your avatar</p>
      <div className="avatar-grid" role="radiogroup" aria-label="Pick your avatar">
        {AVATARS.map((a, i) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={a === avatar}
            className={`avatar-btn ${a === avatar ? 'selected' : ''}`}
            style={{ '--i': i }}
            onClick={() => setAvatar(a)}
          >
            {a}
          </button>
        ))}
      </div>

      <button className="big" disabled={loading || code.length !== 6 || !nickname.trim()}>
        {loading ? 'Joining…' : 'Join game →'}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

// ---------- Step 2b: host logs in / signs up ----------
function HostPanel({ session, onBack }) {
  const navigate = useNavigate()
  const isHost = isRealUser(session)

  return (
    <div className="card panel role-host-panel">
      <button type="button" className="back-btn" onClick={onBack}>← Back</button>
      {isHost ? (
        <div className="host-welcome">
          <h2>Welcome back</h2>
          <p className="muted">{session.user.email}</p>
          <Link to="/host"><button className="big">Open my dashboard →</button></Link>
          <button className="link" onClick={() => supabase.auth.signOut()}>Log out</button>
        </div>
      ) : (
        <>
          <h2>Host login</h2>
          <p className="muted small">Log in or create an account to make and run quizzes.</p>
          <HostAuthForm onDone={() => navigate('/host')} />
        </>
      )}
    </div>
  )
}
