import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import Timer, { useCountdown } from '../components/Timer'
import Confetti from '../components/Confetti'
import { OPTION_STYLES } from '../optionStyles'
import { useReactionChannel, useFloatingEmojis, FloatingEmojis } from '../components/Reactions'

// How long the correct answer stays on screen before the next question starts
const REVEAL_SECONDS = 5

function loadAutoSetting() {
  try { return localStorage.getItem('qb-auto-next') !== 'off' } catch { return true }
}

export default function HostGame() {
  const { gameId } = useParams()
  const [game, setGame] = useState(null)
  const [players, setPlayers] = useState([])
  const [answers, setAnswers] = useState([])
  const [question, setQuestion] = useState(null)
  const [error, setError] = useState(null)
  const [autoNext, setAutoNext] = useState(loadAutoSetting)
  const [revealStartedAt, setRevealStartedAt] = useState(null)
  const revealedFor = useRef(null)   // question id we already revealed
  const busy = useRef(false)         // a "next" call is already on its way

  // Emoji reactions from players float up on the big screen
  const [floating, addFloating] = useFloatingEmojis()
  useReactionChannel(gameId, addFloating)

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

  // 3. Start the short "showing the answer" countdown when we enter reveal
  useEffect(() => {
    setRevealStartedAt(game?.status === 'reveal' ? new Date().toISOString() : null)
  }, [game?.status, game?.current_index])

  // Move to the next question (or the final results).
  // We send the index we're on, so the server ignores a second call for the same question.
  const next = useCallback(async () => {
    if (!game || busy.current) return
    busy.current = true
    setError(null)
    const { data, error } = await supabase.rpc('host_next', {
      p_game_id: gameId,
      p_from_index: game.current_index,
    })
    busy.current = false
    if (error) setError(errorText(error))
    else if (data) setGame(data)
  }, [game, gameId])

  const reveal = useCallback(async () => {
    if (!question || revealedFor.current === question.id) return
    revealedFor.current = question.id
    const { data, error } = await supabase.rpc('host_reveal', { p_game_id: gameId })
    if (error) setError(errorText(error))
    else if (data) setGame(data)
  }, [question, gameId])

  // Question timer → when it hits 0, show the answer
  const isQuestion = game?.status === 'question' && question
  const left = useCountdown(isQuestion ? question.started_at : null, question?.time_limit ?? 20, () => {
    if (game?.status === 'question') reveal()
  })

  // Reveal timer → when it hits 0, go to the next question (if auto is on).
  // After the LAST question it never runs: only the host can open the final results.
  const onLastQuestion = !!question && question.index + 1 >= question.total
  const revealLeft = useCountdown(
    game?.status === 'reveal' && autoNext && !onLastQuestion ? revealStartedAt : null,
    REVEAL_SECONDS,
    () => { if (game?.status === 'reveal') next() }
  )

  const currentAnswers = answers.filter((a) => a.question_id === question?.id)

  // Everyone answered before the time ran out? Show the answer straight away.
  useEffect(() => {
    if (game?.status === 'question' && players.length > 0 && currentAnswers.length >= players.length) {
      reveal()
    }
  }, [currentAnswers.length, players.length, game?.status, reveal])

  function toggleAuto() {
    const value = !autoNext
    setAutoNext(value)
    try { localStorage.setItem('qb-auto-next', value ? 'on' : 'off') } catch { /* ignore */ }
  }

  if (error && !game) return <div className="page"><p className="error">{error}</p><Link to="/host">← Back</Link></div>
  if (!game) return <div className="center muted">Loading…</div>

  // ---------- LOBBY ----------
  if (game.status === 'lobby') {
    return (
      <div className="page stage">
        <FloatingEmojis items={floating} showNames />
        <p className="muted">Join at <strong>{window.location.host}</strong> with code</p>
        <div className="big-code">
          {game.code.split('').map((d, i) => (
            <span key={i} className="code-digit" style={{ '--i': i }}>{d}</span>
          ))}
        </div>

        <p className="muted">
          <span className="live-dot" /> {players.length} player{players.length === 1 ? '' : 's'} joined
        </p>
        <div className="chips">
          {players.map((p) => <span key={p.id} className="chip pop"><span className="chip-avatar">{p.avatar}</span>{p.nickname}</span>)}
          {players.length === 0 && <span className="muted small waiting-dots">Waiting for players</span>}
        </div>

        <button className="big glow" onClick={next} disabled={players.length === 0}>
          {players.length === 0 ? 'Waiting for players…' : 'Start game ▶'}
        </button>
        <AutoToggle on={autoNext} onToggle={toggleAuto} />
        {error && <p className="error">{error}</p>}
      </div>
    )
  }

  // ---------- FINISHED ----------
  if (game.status === 'finished') {
    const top = players.slice(0, 3)
    return (
      <div className="page stage">
        <FloatingEmojis items={floating} showNames />
        <Confetti />
        <h1 className="pop">🏆 Final results</h1>
        <div className="podium">
          {[1, 0, 2].map((i) => top[i] && (
            <div key={top[i].id} className={`podium-step place-${i + 1}`}>
              <span className="podium-avatar">{top[i].avatar}</span>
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
  const rightCount = revealing ? counts[question.correct_index] ?? 0 : 0

  return (
    <div className="page stage">
      <FloatingEmojis items={floating} showNames />
      <div className="row spread full game-top">
        <span className="badge">Question {question.index + 1} / {question.total}</span>
        <span className="badge">
          {currentAnswers.length} / {players.length} answered
        </span>
      </div>

      <h2 key={question.id} className="question-text slide-in">{question.text}</h2>

      {!revealing && <Timer left={left} limit={question.time_limit} />}

      <div className="option-grid" key={`opts-${question.id}`}>
        {question.options.map((opt, i) => {
          const correct = revealing && i === question.correct_index
          const dim = revealing && !correct
          return (
            <div key={i} className={`option stagger ${dim ? 'dim' : ''} ${correct ? 'correct' : ''}`}
              style={{ background: OPTION_STYLES[i].color, '--i': i }}>
              <span className="option-letter">{OPTION_STYLES[i].label}</span>
              <span className="option-text">{opt}</span>
              {revealing && (
                <span className="option-count">
                  <span className="bar grow" style={{ width: `${(counts[i] / maxCount) * 100}%` }} />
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
          <p className="muted fade-in">
            <strong>{rightCount}</strong> of {players.length} got it right
          </p>
          <Leaderboard players={players.slice(0, 5)} />

          {isLast ? (
            <p className="muted small fade-in">That was the last question. Show the results when you're ready.</p>
          ) : autoNext && (
            <div className="auto-bar fade-in">
              <div className="auto-bar-fill" style={{ width: `${(revealLeft / REVEAL_SECONDS) * 100}%` }} />
              <span>Next question in {Math.ceil(revealLeft)}s</span>
            </div>
          )}
          <div className="row center-row">
            <button className={`big ${isLast ? 'glow' : ''}`} onClick={next}>
              {isLast ? 'Show final results 🏆' : autoNext ? 'Next now →' : 'Next question →'}
            </button>
          </div>
        </>
      ) : (
        <button className="secondary" onClick={reveal}>Show answer now</button>
      )}

      <AutoToggle on={autoNext} onToggle={toggleAuto} />
      {error && <p className="error">{error}</p>}
    </div>
  )
}

function AutoToggle({ on, onToggle }) {
  return (
    <label className="auto-toggle">
      <input type="checkbox" checked={on} onChange={onToggle} />
      <span className="switch" />
      <span className="small muted">
        Auto-advance {on ? `on: next question ${REVEAL_SECONDS}s after each answer` : 'off: you click Next'} · final results are always your call
      </span>
    </label>
  )
}

function Leaderboard({ players }) {
  return (
    <ol className="leaderboard">
      {players.map((p, i) => (
        <li key={p.id} className="row-in" style={{ '--i': i }}>
          {/* same score = same rank (1, 2, 2, 4) */}
          <span className="rank">{players.findIndex((x) => x.score === p.score) + 1}</span>
          <span className="lb-avatar">{p.avatar}</span>
          <span className="name">
            {p.nickname}
            {p.streak >= 2 && <span className="streak-badge" title={`${p.streak} correct in a row`}>🔥{p.streak}</span>}
          </span>
          <span className="score">{p.score}</span>
        </li>
      ))}
    </ol>
  )
}
