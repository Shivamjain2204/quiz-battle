import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import Timer, { useCountdown } from '../components/Timer'
import { OPTION_STYLES } from '../optionStyles'
import CountUp from '../components/CountUp'
import Confetti from '../components/Confetti'
import { useReactionChannel, useFloatingEmojis, FloatingEmojis, ReactionBar } from '../components/Reactions'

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

  // Emoji reactions: send to the host's screen (and float on my own screen too)
  const sendReaction = useReactionChannel(gameId, () => {})
  const [floating, addFloating] = useFloatingEmojis()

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
      supabase.from('players').select('id, nickname, avatar, score, streak').eq('game_id', gameId)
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
      <span className="player-name">
        <span className="bar-avatar">{me.avatar}</span>
        {me.nickname}
        {me.streak >= 2 && <span className="streak-badge" key={me.streak}>🔥{me.streak}</span>}
      </span>
      <span className="score-pill"><CountUp value={me.score} /> pts</span>
    </div>
  )

  function react(emoji) {
    sendReaction({ emoji, name: me.nickname, avatar: me.avatar })
    addFloating({ emoji })
  }
  const reactions = (
    <>
      <FloatingEmojis items={floating} />
      <ReactionBar onSend={react} />
    </>
  )

  if (game.status === 'lobby') {
    return (
      <div className="page narrow stage">
        {header}
        {reactions}
        <div className="pulse">⏳</div>
        <h2 className="pop">You're in!</h2>
        <p className="muted">See your name on the host's screen? Waiting for the game to start<span className="waiting-dots" /></p>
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

    // Last place = the lowest rank, when there are 2+ players and not everyone tied
    const lowestRank = Math.max(0, ...ranked.map((p) => p.rank))
    const isLast = ranking.length >= 2 && lowestRank > 1 && myRank === lowestRank
    const mood =
      myRank === 1 ? { icon: '🏆', title: 'You won!', cls: 'win' } :
      isLast       ? { icon: '💪', title: 'Better luck next time!', cls: 'last' } :
      myRank <= 3  ? { icon: '🎉', title: `You finished #${myRank}`, cls: 'podium' } :
                     { icon: '👏', title: `You finished #${myRank}`, cls: 'middle' }

    return (
      <div className="page narrow stage">
        {/* confetti only for the top 3, never for last place */}
        {myRank && (mood.cls === 'win' || mood.cls === 'podium') && <Confetti />}
        {mood.cls === 'last' && <Encourage />}
        {header}
        {reactions}
        <div className={mood.cls === 'last' ? 'flex-emoji' : 'pulse'}>{mood.icon}</div>
        <h2 className="pop">{myRank ? mood.title : 'Game over'}</h2>
        {mood.cls === 'last' && (
          <p className="last-note fade-in">Every champion was once at the bottom. You've got this next round!</p>
        )}
        <p className="muted">
          {mood.cls === 'last' ? `#${myRank} ` : ''}out of {ranking.length} player{ranking.length === 1 ? '' : 's'} · <CountUp value={me.score} start={0} duration={1400} /> points
        </p>

        <div className="final-board">
          <h3 className="final-board-title">Final leaderboard</h3>
          <ol className="leaderboard">
            {ranked.map((p, i) => (
              <li key={p.id} style={{ '--i': i }}
                className={`row-in ${p.id === me.id ? 'me' : ''} ${p.rank <= 3 ? `top top-${p.rank}` : ''}`}>
                <span className="rank">{medal(p.rank)}</span>
                <span className="lb-avatar">{p.avatar}</span>
                <span className="name">
                  {p.nickname}
                  {p.id === me.id && <span className="you-tag">You</span>}
                </span>
                <span className="score">{p.score}</span>
              </li>
            ))}
          </ol>
        </div>

        <Link to="/">
          <button className={mood.cls === 'last' ? 'glow' : 'secondary'}>
            {mood.cls === 'last' ? 'Rematch? Play again 🔁' : 'Play again'}
          </button>
        </Link>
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
        {reactions}
        <div className={`result ${right ? 'right' : 'wrong'}`}>
          <div className="result-icon">{right ? '✓' : '✗'}</div>
          <h2>{myAnswer ? (right ? 'Correct!' : 'Not quite') : "Time's up"}</h2>
          {myAnswer && <p className="points-pop">+<CountUp value={myAnswer.points - (myAnswer.bonus || 0)} start={0} /> points</p>}
          {myAnswer?.bonus > 0 && (
            <p className="streak-bonus">🔥 {me.streak} in a row! <strong>+{myAnswer.bonus} bonus</strong></p>
          )}
          {right && !(myAnswer?.bonus > 0) && me.streak === 2 && (
            <p className="streak-hint">🔥 2 in a row. One more for a bonus!</p>
          )}
        </div>
        <p className="muted fade-in">
          Answer: <strong>{OPTION_STYLES[question.correct_index]?.label}. {question.options[question.correct_index]}</strong>
        </p>
        <p className="muted small fade-in">
          {question.index + 1 >= question.total ? 'Final results coming up' : 'Next question coming up'}
          <span className="waiting-dots" />
        </p>
      </div>
    )
  }

  // Question screen
  return (
    <div className="page narrow stage">
      {header}
      {reactions}
      <p className="badge">Question {question.index + 1} / {question.total}</p>
      <h2 key={question.id} className="question-text small-q slide-in">{question.text}</h2>
      <Timer left={left} limit={question.time_limit} />

      {picked !== null ? (
        <div className="waiting">
          <span className="option-letter big-letter locked" style={{ background: OPTION_STYLES[picked].color }}>
            {OPTION_STYLES[picked].label}
          </span>
          <p>Answer locked in. Waiting for others<span className="waiting-dots" /></p>
        </div>
      ) : left <= 0 ? (
        <p className="muted pop">Time's up!</p>
      ) : (
        <div className="option-grid tap" key={`opts-${question.id}`}>
          {question.options.map((opt, i) => (
            <button key={i} className="option stagger" style={{ background: OPTION_STYLES[i].color, '--i': i }}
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

// Gentle rising bubbles with cheer-up emojis (instead of confetti) for last place
function Encourage() {
  const items = ['💪', '⭐', '🔥', '🙌', '💫', '🚀', '✨', '💪', '⭐', '🔥', '🙌', '🚀']
  return (
    <div className="encourage" aria-hidden="true">
      {items.map((e, i) => (
        <span key={i} style={{ left: `${(i * 8.3 + 4) % 100}%`, animationDelay: `${(i % 6) * 0.45}s`, '--d': `${4 + (i % 4)}s` }}>
          {e}
        </span>
      ))}
    </div>
  )
}
