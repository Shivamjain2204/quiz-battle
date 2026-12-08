import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import { sampleQuiz } from '../sampleQuiz'
import AiLoader from '../components/AiLoader'
import Logo from '../components/Logo'

const TOPIC_IDEAS = ['JavaScript', 'Indian history', 'Cricket', 'Space', 'World capitals', 'Bollywood']

export default function Dashboard({ session }) {
  const navigate = useNavigate()
  const [quizzes, setQuizzes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  // AI quiz generator
  const [topic, setTopic] = useState('')
  const [count, setCount] = useState(5)
  const [difficulty, setDifficulty] = useState('medium')
  const [generating, setGenerating] = useState(false)

  async function load() {
    // questions(count) = ask Supabase to also count the questions of each quiz
    const { data, error } = await supabase
      .from('quizzes')
      .select('id, title, created_at, questions(count)')
      .order('created_at', { ascending: false })
    if (error) setError(errorText(error))
    else setQuizzes(data)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function createQuiz() {
    const { data, error } = await supabase
      .from('quizzes').insert({ title: 'Untitled quiz' }).select().single()
    if (error) return setError(errorText(error))
    navigate(`/host/quiz/${data.id}`)
  }

  async function addSample() {
    setBusy(true)
    const { data: quiz, error } = await supabase
      .from('quizzes').insert({ title: sampleQuiz.title }).select().single()
    if (error) { setBusy(false); return setError(errorText(error)) }

    const rows = sampleQuiz.questions.map((q, i) => ({ ...q, quiz_id: quiz.id, position: i }))
    const { error: qError } = await supabase.from('questions').insert(rows)
    if (qError) setError(errorText(qError))
    setBusy(false)
    load()
  }

  async function generateQuiz(e) {
    e.preventDefault()
    if (topic.trim().length < 2) return
    setError(null)
    setGenerating(true)

    // Calls our Edge Function. supabase-js sends the host's login token with it.
    const { data, error } = await supabase.functions.invoke('generate-quiz', {
      body: { topic: topic.trim(), count, difficulty },
    })

    setGenerating(false)
    if (error) {
      // The function sends { error: '...' } — read it for a helpful message
      let message = error.message
      try { message = (await error.context.json()).error || message } catch { /* keep default */ }
      return setError(message)
    }
    // Open the new quiz so the host can check it before playing
    navigate(`/host/quiz/${data.quiz_id}?generated=1`)
  }

  async function startGame(quizId) {
    setBusy(true)
    const { data, error } = await supabase.rpc('create_game', { p_quiz_id: quizId })
    setBusy(false)
    if (error) return setError(errorText(error))
    navigate(`/host/game/${data.id}`)
  }

  async function deleteQuiz(id) {
    if (!window.confirm('Delete this quiz?')) return
    const { error } = await supabase.from('quizzes').delete().eq('id', id)
    if (error) return setError(errorText(error))
    setQuizzes(quizzes.filter((q) => q.id !== id))
  }

  return (
    <div className="page">
      <header className="topbar">
        <div className="row">
          <Logo size={40} />
          <div>
            <h1>My Quizzes</h1>
            <p className="muted small">{session.user.email}</p>
          </div>
        </div>
        <div className="row">
          <Link to="/host/history"><button className="secondary">📜 Past games</button></Link>
          <button className="secondary" onClick={() => supabase.auth.signOut()}>Log out</button>
        </div>
      </header>

      <form className="card ai-card" onSubmit={generateQuiz}>
        <div className="ai-card-head">
          <span className="ai-badge">✨ AI</span>
          <div>
            <h3>Generate a quiz from any topic</h3>
            <p className="muted small">Type a topic and Claude writes the questions for you.</p>
          </div>
        </div>
        <input
          placeholder="e.g. React hooks, Indian freedom struggle, IPL 2024…"
          maxLength={100}
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
        />
        <div className="chips left">
          {TOPIC_IDEAS.map((t) => (
            <button type="button" key={t} className="chip-btn" onClick={() => setTopic(t)}>{t}</button>
          ))}
        </div>
        <div className="row">
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[3, 5, 7, 10].map((n) => <option key={n} value={n}>{n} questions</option>)}
          </select>
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
          <button className="ai-btn" disabled={generating || topic.trim().length < 2}>✨ Generate quiz</button>
        </div>
      </form>

      {generating && <AiLoader topic={topic.trim()} />}

      <div className="row">
        <button onClick={createQuiz}>+ New quiz</button>
        <button className="secondary" onClick={addSample} disabled={busy}>Add sample quiz</button>
      </div>

      {error && <p className="error">{error}</p>}

      {loading ? (
        <p className="center muted">Loading…</p>
      ) : quizzes.length === 0 ? (
        <p className="center muted">No quizzes yet. Create one, or add the sample quiz to try it out.</p>
      ) : (
        <ul className="list">
          {quizzes.map((q, i) => {
            const count = q.questions?.[0]?.count ?? 0
            return (
              <li key={q.id} className="card quiz-row row-in lift" style={{ '--i': i }}>
                <div>
                  <h3>{q.title}</h3>
                  <p className="muted small">{count} question{count === 1 ? '' : 's'}</p>
                </div>
                <div className="row">
                  <button onClick={() => startGame(q.id)} disabled={busy || count === 0}>▶ Start</button>
                  <button className="secondary" onClick={() => navigate(`/host/quiz/${q.id}`)}>Edit</button>
                  <button className="danger" onClick={() => deleteQuiz(q.id)}>Delete</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
