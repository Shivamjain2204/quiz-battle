import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'

const STATUS_LABEL = { lobby: 'Waiting in lobby', question: 'In progress', reveal: 'In progress', finished: 'Finished' }

export function formatDate(iso) {
  return new Date(iso).toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  })
}

// List of every game this host has run, newest first
export default function History({ session }) {
  const [games, setGames] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    async function load() {
      // One query: each game + its quiz title + its players.
      // Supabase follows the foreign keys for us (games → quizzes, players → games).
      const { data, error } = await supabase
        .from('games')
        .select('id, code, status, created_at, quizzes(title), players(id, nickname, avatar, score)')
        .eq('host_id', session.user.id)
        .order('created_at', { ascending: false })
      if (error) setError(errorText(error))
      else setGames(data)
      setLoading(false)
    }
    load()
  }, [session.user.id])

  async function remove(id) {
    if (!window.confirm('Delete this game from your history?')) return
    const { error } = await supabase.from('games').delete().eq('id', id)
    if (error) return setError(errorText(error))
    setGames(games.filter((g) => g.id !== id))
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link to="/host" className="small">← My quizzes</Link>
          <h1>📜 Past games</h1>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      {loading ? (
        <p className="center muted">Loading…</p>
      ) : games.length === 0 ? (
        <div className="card center empty fade-in">
          <p className="empty-icon">🎲</p>
          <p>No games yet. Start one from <Link to="/host">My quizzes</Link>.</p>
        </div>
      ) : (
        <ul className="list">
          {games.map((g, i) => {
            const players = [...(g.players || [])].sort((a, b) => b.score - a.score)
            const winner = g.status === 'finished' ? players[0] : null
            const live = g.status !== 'finished'
            return (
              <li key={g.id} className="card history-row row-in lift" style={{ '--i': i }}>
                <div className="history-main">
                  <div className="row">
                    <h3>{g.quizzes?.title || 'Deleted quiz'}</h3>
                    <span className={`status-pill ${live ? 'live' : ''}`}>{STATUS_LABEL[g.status]}</span>
                  </div>
                  <p className="muted small">
                    {formatDate(g.created_at)} · {players.length} player{players.length === 1 ? '' : 's'} · code {g.code}
                  </p>
                  {winner && (
                    <p className="winner-line">
                      🏆 <span>{winner.avatar}</span> <strong>{winner.nickname}</strong>
                      <span className="muted"> won with {winner.score} pts</span>
                    </p>
                  )}
                </div>
                <div className="row">
                  {live ? (
                    <Link to={`/host/game/${g.id}`}><button>Resume ▶</button></Link>
                  ) : (
                    <Link to={`/host/history/${g.id}`}><button className="secondary">View results</button></Link>
                  )}
                  <button className="danger" onClick={() => remove(g.id)}>Delete</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
