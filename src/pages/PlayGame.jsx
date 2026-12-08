import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import Timer, { useCountdown } from '../components/Timer'
import { OPTION_STYLES } from '../optionStyles'

export default function PlayGame({ session }) {
  const { gameId } = useParams()
  const [game, setGame] = useState(null)
  const [me, setMe] = useState(null)
  const [question, setQuestion] = useState(null)
  const [myAnswer, setMyAnswer] = useState(null)   // my saved answer row for this question
  const [picked, setPicked] = useState(null)       // what I tapped (shown instantly)
  const [ranking, setRanking] = useState([])
  const [error, setError] = useState(null)
  const [notInGame, setNotInGame] = useState(false)

  const userId = session?.user?.id

  // 1. Load my game + my player row, then listen for live changes
  useEffect(() => {
    if (!userId) return

    async function load() {
      const { data: g } = await supabase.from('games').select('*').eq('id', gameId).maybeSingle()
      const { data: p } = await supabase
        .from('players').select('*').eq('game_id', gameId).eq('user_id', userId).maybeSingle()
      if (!g || !p) return setNotInGame(true)
      setGame(g)
      setMe(p)
    }
    load()

    const channel = supabase
      .channel(`play-${gameId}`)
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
        (payload) => setGame(payload.new))
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'players', filter: `game_id=eq.${gameId}` },
        (payload) => { if (payload.new.user_id === userId) setMe(payload.new) })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [gameId, userId])

  // 2. When the host moves on: get the question, and my answer to it (if any)
  useEffect(() => {
    if (!game) return
    if (game.status === 'finished') {
      supabase.from('players').select('id, nickname, score').eq('game_id', gameId)
        .order('score', { ascending: false })
        .then(({ data }) => data && setRanking(data))
      return
    }
    if (game.current_index < 0) return

    async function loadQuestion() {
      const { data: q, error } = await supabase.rpc('get_question', { p_game_id: gameId })
      if (error) return setError(errorText(error))
      setQuestion(q)
      if (!q) return
      const { data: a } = await supabase
        .from('answers').select('*').eq('question_id', q.id).eq('user_id', userId).maybeSingle()
      setMyAnswer(a)
      setPicked(a ? a.choice : null)
    }
    loadQuestion()
  }, [game?.status, game?.current_index, gameId, userId])

  const isQuestion = game?.status === 'question' && question
  const left = useCountdown(isQuestion ? question.started_at : null, question?.time_limit ?? 20)

  async function answer(choice) {
    if (picked !== null || left <= 0) return
    setPicked(choice)
    setError(null)
    const { error } = await supabase.rpc('submit_answer', { p_game_id: gameId, p_choice: choice })
    if (error) {
      setError(errorText(error))
      setPicked(null)
    }
  }

  // ---------- screens ----------
  if (session === undefined) return <div className="center muted">Loading…</div>

  if (!session || notInGame) {
    return (
      <div className="page narrow stage">
        <p>You're not in this game.</p>
        <Link to="/"><button>Join a game</button></Link>
      </div>
    )
  }

  if (!game || !me) return <div className="center muted">Loading…</div>

  const header = (
    <div className="player-bar">
      <span>{me.nickname}</span>
      <span className="score-pill">{me.score} pts</span>
    </div>
  )

  if (game.status === 'lobby') {
    return (
      <div className="page narrow stage">
        {header}
        <div className="pulse">⏳</div>
        <h2>You're in!</h2>
        <p className="muted">See your name on the host's screen? Waiting for the game to start…</p>
      </div>
    )
  }

  if (game.status === 'finished') {
    // Same score = same rank (e.g. 1, 2, 2, 4)
    const ranked = ranking.map((p) => ({
      ...p,
      rank: ranking.findIndex((x) => x.score === p.score) + 1,
    }))
    const myRank = ranked.find((p) => p.id === me.id)?.rank
    const medal = (rank) => ({ 1: '🥇', 2: '🥈', 3: '🥉' }[rank] || rank)

    return (
      <div className="page narrow stage">
        {header}
        <div className="pulse">{myRank === 1 ? '🏆' : myRank <= 3 ? '🎉' : '👏'}</div>
        <h2>{myRank ? `You finished #${myRank}` : 'Game over'}</h2>
        <p className="muted">out of {ranking.length} player{ranking.length === 1 ? '' : 's'} · {me.score} points</p>

        <div className="final-board">
          <h3 className="final-board-title">Final leaderboard</h3>
          <ol className="leaderboard">
            {ranked.map((p) => (
              <li key={p.id} className={`${p.id === me.id ? 'me' : ''} ${p.rank <= 3 ? `top top-${p.rank}` : ''}`}>
                <span className="rank">{medal(p.rank)}</span>
                <span className="name">
                  {p.nickname}
                  {p.id === me.id && <span className="you-tag">You</span>}
                </span>
                <span className="score">{p.score}</span>
              </li>
            ))}
          </ol>
        </div>

        <Link to="/"><button className="secondary">Play again</button></Link>
      </div>
    )
  }

  if (!question) return <div className="center muted">Get ready…</div>

  // Reveal: did I get it right?
  if (game.status === 'reveal') {
    const right = myAnswer?.is_correct
    return (
      <div className="page narrow stage">
        {header}
        <div className={`result ${right ? 'right' : 'wrong'}`}>
          <div className="result-icon">{right ? '✓' : '✗'}</div>
          <h2>{myAnswer ? (right ? 'Correct!' : 'Not quite') : "Time's up"}</h2>
          {myAnswer && <p>+{myAnswer.points} points</p>}
        </div>
        <p className="muted">
          Answer: <strong>{OPTION_STYLES[question.correct_index]?.label}. {question.options[question.correct_index]}</strong>
        </p>
      </div>
    )
  }

  // Question screen
  return (
    <div className="page narrow stage">
      {header}
      <p className="muted small">Question {question.index + 1} / {question.total}</p>
      <h2 className="question-text small-q">{question.text}</h2>
      <Timer left={left} limit={question.time_limit} />

      {picked !== null ? (
        <div className="waiting">
          <span className="option-letter big-letter" style={{ background: OPTION_STYLES[picked].color }}>
            {OPTION_STYLES[picked].label}
          </span>
          <p>Answer locked in. Waiting for others…</p>
        </div>
      ) : left <= 0 ? (
        <p className="muted">Time's up!</p>
      ) : (
        <div className="option-grid tap">
          {question.options.map((opt, i) => (
            <button key={i} className="option" style={{ background: OPTION_STYLES[i].color }}
              onClick={() => answer(i)}>
              <span className="option-letter">{OPTION_STYLES[i].label}</span>
              <span className="option-text">{opt}</span>
            </button>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}
