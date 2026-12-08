import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { supabase, errorText } from '../supabaseClient'
import { OPTION_STYLES } from '../optionStyles'

const emptyQuestion = () => ({
  id: null,
  text: '',
  options: ['', '', '', ''],
  correct_index: 0,
  time_limit: 20,
})

export default function QuizEditor() {
  const { quizId } = useParams()
  const [searchParams] = useSearchParams()
  const justGenerated = searchParams.get('generated') === '1'
  const [title, setTitle] = useState('')
  const [questions, setQuestions] = useState([])
  const [removedIds, setRemovedIds] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: quiz, error } = await supabase
        .from('quizzes').select('title').eq('id', quizId).single()
      if (error) { setLoading(false); return setError(errorText(error)) }

      const { data: qs } = await supabase
        .from('questions').select('*').eq('quiz_id', quizId).order('position')

      setTitle(quiz.title)
      // Always show 4 option boxes in the editor, even if a question has fewer
      setQuestions(
        (qs || []).map((q) => ({
          ...q,
          options: [...q.options, '', '', '', ''].slice(0, 4),
        }))
      )
      setLoading(false)
    }
    load()
  }, [quizId])

  function updateQuestion(index, changes) {
    setSaved(false)
    setQuestions(questions.map((q, i) => (i === index ? { ...q, ...changes } : q)))
  }

  function updateOption(qIndex, oIndex, value) {
    const options = [...questions[qIndex].options]
    options[oIndex] = value
    updateQuestion(qIndex, { options })
  }

  function removeQuestion(index) {
    const q = questions[index]
    if (q.id) setRemovedIds([...removedIds, q.id])
    setQuestions(questions.filter((_, i) => i !== index))
    setSaved(false)
  }

  function moveQuestion(index, dir) {
    const next = [...questions]
    const target = index + dir
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    setQuestions(next)
    setSaved(false)
  }

  // Turn the editor version (always 4 boxes) into what the database wants
  function toRow(q, position) {
    const filled = q.options.map((text, i) => ({ text: text.trim(), i })).filter((o) => o.text)
    if (!q.text.trim()) throw new Error(`Question ${position + 1} has no text`)
    if (filled.length < 2) throw new Error(`Question ${position + 1} needs at least 2 options`)
    const correct = filled.findIndex((o) => o.i === q.correct_index)
    if (correct === -1) throw new Error(`Question ${position + 1}: the correct answer box is empty`)

    return {
      quiz_id: quizId,
      position,
      text: q.text.trim(),
      options: filled.map((o) => o.text),
      correct_index: correct,
      time_limit: Number(q.time_limit),
    }
  }

  async function save() {
    setError(null)
    setSaved(false)

    let rows
    try {
      rows = questions.map((q, i) => ({ id: q.id, ...toRow(q, i) }))
    } catch (e) {
      return setError(e.message)
    }

    setSaving(true)
    try {
      const { error: tErr } = await supabase
        .from('quizzes').update({ title: title.trim() || 'Untitled quiz' }).eq('id', quizId)
      if (tErr) throw tErr

      if (removedIds.length) {
        const { error } = await supabase.from('questions').delete().in('id', removedIds)
        if (error) throw error
      }

      // Existing questions → update. New questions → insert.
      const existing = rows.filter((r) => r.id)
      const fresh = rows.filter((r) => !r.id).map(({ id, ...r }) => r)

      if (existing.length) {
        const { error } = await supabase.from('questions').upsert(existing)
        if (error) throw error
      }
      let inserted = []
      if (fresh.length) {
        const { data, error } = await supabase.from('questions').insert(fresh).select()
        if (error) throw error
        inserted = data
      }

      // Give new questions their database ids so the next save updates them
      let k = 0
      setQuestions(questions.map((q) => (q.id ? q : { ...q, id: inserted[k++]?.id ?? null })))
      setRemovedIds([])
      setSaved(true)
    } catch (e) {
      setError(errorText(e))
    }
    setSaving(false)
  }

  if (loading) return <div className="center muted">Loading…</div>

  return (
    <div className="page">
      <header className="topbar">
        <Link to="/host">← My quizzes</Link>
        <div className="row">
          {saved && <span className="success small">Saved ✓</span>}
          <button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save quiz'}</button>
        </div>
      </header>

      <input
        className="title-input"
        placeholder="Quiz title"
        value={title}
        onChange={(e) => { setTitle(e.target.value); setSaved(false) }}
      />

      {justGenerated && (
        <p className="ai-note">✨ Claude wrote these questions. Give them a quick check, fix anything that looks off, and save.</p>
      )}

      {error && <p className="error">{error}</p>}

      <ol className="list">
        {questions.map((q, qi) => (
          <li key={q.id ?? `new-${qi}`} className="card">
            <div className="row spread">
              <strong>Question {qi + 1}</strong>
              <div className="row">
                <button className="secondary small-btn" onClick={() => moveQuestion(qi, -1)} disabled={qi === 0}>↑</button>
                <button className="secondary small-btn" onClick={() => moveQuestion(qi, 1)} disabled={qi === questions.length - 1}>↓</button>
                <button className="danger small-btn" onClick={() => removeQuestion(qi)}>Remove</button>
              </div>
            </div>

            <textarea
              rows={2}
              placeholder="Type your question…"
              value={q.text}
              onChange={(e) => updateQuestion(qi, { text: e.target.value })}
            />

            <p className="muted small">Fill 2 to 4 options. Click the circle to mark the correct one.</p>
            <div className="option-edit-grid">
              {q.options.map((opt, oi) => (
                <label key={oi} className="option-edit" style={{ borderColor: OPTION_STYLES[oi].color }}>
                  <input
                    type="radio"
                    name={`correct-${qi}`}
                    checked={q.correct_index === oi}
                    onChange={() => updateQuestion(qi, { correct_index: oi })}
                  />
                  <span className="option-letter" style={{ background: OPTION_STYLES[oi].color }}>
                    {OPTION_STYLES[oi].label}
                  </span>
                  <input
                    placeholder={`Option ${OPTION_STYLES[oi].label}${oi > 1 ? ' (optional)' : ''}`}
                    value={opt}
                    onChange={(e) => updateOption(qi, oi, e.target.value)}
                  />
                </label>
              ))}
            </div>

            <label className="row small muted">
              Time limit
              <select
                value={q.time_limit}
                onChange={(e) => updateQuestion(qi, { time_limit: Number(e.target.value) })}
              >
                {[10, 15, 20, 30, 45, 60].map((s) => <option key={s} value={s}>{s} seconds</option>)}
              </select>
            </label>
          </li>
        ))}
      </ol>

      <button className="secondary wide" onClick={() => { setQuestions([...questions, emptyQuestion()]); setSaved(false) }}>
        + Add question
      </button>
    </div>
  )
}
