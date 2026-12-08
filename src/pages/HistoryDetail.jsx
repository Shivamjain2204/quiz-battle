import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import { OPTION_STYLES } from '../optionStyles'
import { formatDate } from './History'

// Results of one past game: final leaderboard + how each question went
export default function HistoryDetail() {
  const { gameId } = useParams()
  const [game, setGame] = useState(null)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState([])
  const [error, setError] = useState(null)

  useEffect(() => {
    async function load() {
      const { data: g, error } = await supabase
        .from('games')
        .select('id, code, status, created_at, quiz_id, quizzes(title), players(id, nickname, avatar, score)')
        .eq('id', gameId)
        .single()
      if (error) return setError(errorText(error))
      setGame(g)

      // The host owns the quiz, so RLS lets them read the questions (with answers)
      const [{ data: qs }, { data: ans }] = await Promise.all([
        supabase.from('questions').select('id, text, options, correct_index, position')
          .eq('quiz_id', g.quiz_id).order('position'),
        supabase.from('answers').select('question_id, player_id, choice, is_correct, points, bonus')
          .eq('game_id', gameId),
      ])
      setQuestions(qs || [])
      setAnswers(ans || [])
    }
    load()
  }, [gameId])

  if (error) return <div className="page"><p className="error">{error}</p><Link to="/host/history">← Past games</Link></div>
  if (!game) return <div className="center muted">Loading…</div>

  const players = [...game.players].sort((a, b) => b.score - a.score)
  const rankOf = (p) => players.findIndex((x) => x.score === p.score) + 1
  const medal = (r) => ({ 1: '🥇', 2: '🥈', 3: '🥉' }[r] || r)
  const totalAnswers = answers.length
  const totalRight = answers.filter((a) => a.is_correct).length

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <Link to="/host/history" className="small">← Past games</Link>
          <h1>{game.quizzes?.title || 'Deleted quiz'}</h1>
          <p className="muted small">{formatDate(game.created_at)} · code {game.code}</p>
        </div>
      </header>

      <div className="stat-row">
        <div className="card stat row-in" style={{ '--i': 0 }}><span className="stat-num">{players.length}</span><span className="muted small">players</span></div>
        <div className="card stat row-in" style={{ '--i': 1 }}><span className="stat-num">{questions.length}</span><span className="muted small">questions</span></div>
        <div className="card stat row-in" style={{ '--i': 2 }}>
          <span className="stat-num">{totalAnswers ? Math.round((totalRight / totalAnswers) * 100) : 0}%</span>
          <span className="muted small">answers correct</span>
        </div>
      </div>

      <h2 className="section-title">Final leaderboard</h2>
      <ol className="leaderboard wide">
        {players.map((p, i) => (
          <li key={p.id} className={`row-in ${rankOf(p) === 1 ? 'top-1' : ''}`} style={{ '--i': i }}>
            <span className="rank">{medal(rankOf(p))}</span>
            <span className="lb-avatar">{p.avatar}</span>
            <span className="name">{p.nickname}</span>
            <span className="score">{p.score}</span>
          </li>
        ))}
        {players.length === 0 && <p className="muted">Nobody joined this game.</p>}
      </ol>

      <h2 className="section-title">Question by question</h2>
      <ol className="list q-stats">
        {questions.map((q, i) => {
          const qa = answers.filter((a) => a.question_id === q.id)
          const right = qa.filter((a) => a.is_correct).length
          const pct = players.length ? Math.round((right / players.length) * 100) : 0
          const tone = pct >= 70 ? 'easy' : pct >= 40 ? 'medium' : 'hard'
          return (
            <li key={q.id} className="card row-in" style={{ '--i': i }}>
              <div className="row spread">
                <strong className="q-title">{i + 1}. {q.text}</strong>
                <span className={`tone-pill ${tone}`}>{tone === 'easy' ? 'Easy' : tone === 'medium' ? 'Medium' : 'Hard'}</span>
              </div>
              <p className="small">
                <span className="mini-letter" style={{ background: OPTION_STYLES[q.correct_index].color }}>
                  {OPTION_STYLES[q.correct_index].label}
                </span>
                {q.options[q.correct_index]}
              </p>
              <div className="pct-bar"><div className={`pct-fill ${tone}`} style={{ width: `${pct}%` }} /></div>
              <p className="muted small">
                {right} of {players.length} got it right ({pct}%) · {qa.length} answered
              </p>
            </li>
          )
        })}
      </ol>
      {questions.length === 0 && (
        <p className="muted small">The quiz for this game was deleted, so question details aren't available.</p>
      )}
    </div>
  )
}
