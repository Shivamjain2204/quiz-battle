import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import Timer, { useCountdown } from '../components/Timer'
import { OPTION_STYLES } from '../optionStyles'

export default function HostGame() {
  const { gameId } = useParams()
  const [game, setGame] = useState(null)
  const [players, setPlayers] = useState([])
  const [answers, setAnswers] = useState([])
  const [question, setQuestion] = useState(null)
  const [error, setError] = useState(null)
  const revealedFor = useRef(null)

  const loadPlayers = useCallback(async () => {
    const { data } = await supabase
      .from('players').select('*').eq('game_id', gameId).order('score', { ascending: false })
    if (data) setPlayers(data)
  }, [gameId])

  // 1. First load + live updates (Realtime)
  useEffect(() => {
    async function load() {
      const { data, error } = await supabase.from('games').select('*').eq('id', gameId).single()
      if (error) return setError(errorText(error))
      setGame(data)
      loadPlayers()
      const { data: ans } = await supabase.from('answers').select('*').eq('game_id', gameId)
      if (ans) setAnswers(ans)
    }
    load()

    // Listen to database changes for THIS game only
    const channel = supabase
      .channel(`host-${gameId}`)
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
        (payload) => setGame(payload.new))
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `game_id=eq.${gameId}` },
        () => loadPlayers())
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'answers', filter: `game_id=eq.${gameId}` },
        (payload) => setAnswers((prev) =>
          prev.some((a) => a.id === payload.new.id) ? prev : [...prev, payload.new]))
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [gameId, loadPlayers])

  // 2. Whenever the game moves on, fetch the current question
  useEffect(() => {
    if (!game || game.current_index < 0) return setQuestion(null)
    supabase.rpc('get_question', { p_game_id: gameId }).then(({ data, error }) => {
      if (error) setError(errorText(error))
      else setQuestion(data)
    })
  }, [game?.status, game?.current_index, gameId])

  async function next() {
    setError(null)
    const { data, error } = await supabase.rpc('host_next', { p_game_id: gameId })
    if (error) setError(errorText(error))
    else setGame(data)
  }

  const reveal = useCallback(async () => {
    if (!question || revealedFor.current === question.id) return
    revealedFor.current = question.id
    const { data, error } = await supabase.rpc('host_reveal', { p_game_id: gameId })
    if (error) setError(errorText(error))
    else if (data) setGame(data)
  }, [question, gameId])

  const isQuestion = game?.status === 'question' && question
  const left = useCountdown(isQuestion ? question.started_at : null, question?.time_limit ?? 20, () => {
    if (game?.status === 'question') reveal()
  })

  const currentAnswers = answers.filter((a) => a.question_id === question?.id)

  // Everyone answered? Show the answer straight away.
  useEffect(() => {
    if (game?.status === 'question' && players.length > 0 && currentAnswers.length >= players.length) {
      reveal()
    }
  }, [currentAnswers.length, players.length, game?.status, reveal])

  if (error && !game) return <div className="page"><p className="error">{error}</p><Link to="/host">← Back</Link></div>
  if (!game) return <div className="center muted">Loading…</div>

  // ---------- LOBBY ----------
  if (game.status === 'lobby') {
    return (
      <div className="page stage">
        <p className="muted">Join at <strong>{window.location.host}</strong> with code</p>
        <div className="big-code">{game.code}</div>

        <p className="muted">{players.length} player{players.length === 1 ? '' : 's'} joined</p>
        <div className="chips">
          {players.map((p) => <span key={p.id} className="chip pop">{p.nickname}</span>)}
        </div>

        <button className="big" onClick={next} disabled={players.length === 0}>
          {players.length === 0 ? 'Waiting for players…' : 'Start game ▶'}
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    )
  }

  // ---------- FINISHED ----------
  if (game.status === 'finished') {
    const top = players.slice(0, 3)
    return (
      <div className="page stage">
        <h1>🏆 Final results</h1>
        <div className="podium">
          {[1, 0, 2].map((i) => top[i] && (
            <div key={top[i].id} className={`podium-step place-${i + 1}`}>
              <span className="podium-name">{top[i].nickname}</span>
              <span className="podium-score">{top[i].score}</span>
              <div className="podium-block">{i + 1}</div>
            </div>
          ))}
        </div>
        <Leaderboard players={players} />
        <Link to="/host"><button className="secondary">Back to my quizzes</button></Link>
      </div>
    )
  }

  if (!question) return <div className="center muted">Loading question…</div>

  // ---------- QUESTION + REVEAL ----------
  const revealing = game.status === 'reveal'
  const counts = question.options.map((_, i) => currentAnswers.filter((a) => a.choice === i).length)
  const maxCount = Math.max(1, ...counts)
  const isLast = question.index + 1 >= question.total

  return (
    <div className="page stage">
      <div className="row spread full">
        <span className="muted">Question {question.index + 1} / {question.total}</span>
        <span className="muted">{currentAnswers.length} / {players.length} answered</span>
      </div>

      <h2 className="question-text">{question.text}</h2>

      {!revealing && <Timer left={left} limit={question.time_limit} />}

      <div className="option-grid">
        {question.options.map((opt, i) => {
          const correct = revealing && i === question.correct_index
          const dim = revealing && !correct
          return (
            <div key={i} className={`option ${dim ? 'dim' : ''} ${correct ? 'correct' : ''}`}
              style={{ background: OPTION_STYLES[i].color }}>
              <span className="option-letter">{OPTION_STYLES[i].label}</span>
              <span className="option-text">{opt}</span>
              {revealing && (
                <span className="option-count">
                  <span className="bar" style={{ width: `${(counts[i] / maxCount) * 100}%` }} />
                  {counts[i]}
                </span>
              )}
              {correct && <span className="tick">✓</span>}
            </div>
          )
        })}
      </div>

      {revealing ? (
        <>
          <Leaderboard players={players.slice(0, 5)} />
          <button className="big" onClick={next}>{isLast ? 'Show final results 🏆' : 'Next question →'}</button>
        </>
      ) : (
        <button className="secondary" onClick={reveal}>Show answer now</button>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

function Leaderboard({ players }) {
  return (
    <ol className="leaderboard">
      {players.map((p, i) => (
        <li key={p.id}>
          <span className="rank">{i + 1}</span>
          <span className="name">{p.nickname}</span>
          <span className="score">{p.score}</span>
        </li>
      ))}
    </ol>
  )
}
