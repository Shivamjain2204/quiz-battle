// =====================================================================
// Edge Function: generate-quiz
// Takes a topic → asks Claude for questions → saves them as a new quiz.
//
// Runs on Supabase's servers, so the Claude API key stays secret.
// Needs one secret: ANTHROPIC_API_KEY  (Edge Functions → Secrets)
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2'

const MODEL = 'claude-haiku-5-5' // fast + cheap. Swap to 'claude-sonnet-5-5' for trickier questions.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

// We force Claude to answer by "calling" this tool, so we always get clean JSON back
const quizTool = {
  name: 'create_quiz',
  description: 'Save a multiple-choice quiz.',
  input_schema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short, fun quiz title (max 50 characters)' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string', description: 'The question (max 150 characters)' },
            options: {
              type: 'array',
              items: { type: 'string' },
              minItems: 4,
              maxItems: 4,
              description: 'Exactly 4 short answer options (max 60 characters each)',
            },
            correct_index: { type: 'integer', minimum: 0, maximum: 3 },
          },
          required: ['text', 'options', 'correct_index'],
        },
      },
    },
    required: ['title', 'questions'],
  },
}

// Mix up the options so the right answer isn't always in the same spot
function shuffleOptions(options: string[], correctIndex: number) {
  const items = options.map((text, i) => ({ text, correct: i === correctIndex }))
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return { options: items.map((o) => o.text), correct_index: items.findIndex((o) => o.correct) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)

  try {
    // 1. Who is calling? Use THEIR login, so RLS still applies when we save.
    const authHeader = req.headers.get('Authorization') ?? ''
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    )
    const token = authHeader.replace('Bearer ', '')
    const { data: { user } } = await supabase.auth.getUser(token)
    if (!user || user.is_anonymous) return json({ error: 'Please log in as a host first' }, 401)

    // 2. Read + check the input
    const body = await req.json().catch(() => ({}))
    const topic = String(body.topic ?? '').trim()
    const count = Math.min(10, Math.max(3, Number(body.count) || 5))
    const difficulty = ['easy', 'medium', 'hard'].includes(body.difficulty) ? body.difficulty : 'medium'
    const timeLimit = [10, 15, 20, 30].includes(Number(body.time_limit)) ? Number(body.time_limit) : 20

    if (topic.length < 2 || topic.length > 100) {
      return json({ error: 'Topic should be 2 to 100 characters' }, 400)
    }

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (!apiKey) return json({ error: 'ANTHROPIC_API_KEY secret is not set in Supabase' }, 500)

    // 3. Ask Claude
    const prompt = `Create a ${difficulty} multiple-choice quiz with exactly ${count} questions about this topic: "${topic}".

Rules:
- Every question must be factually correct, with exactly ONE right answer.
- Give 4 short options per question. Wrong options should be believable, not silly.
- Keep questions short enough to read in a few seconds on a phone.
- Cover different parts of the topic. Don't repeat the same idea.
- If the topic is unclear, pick the most common meaning.`

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 3000,
        tools: [quizTool],
        tool_choice: { type: 'tool', name: 'create_quiz' },
        messages: [{ role: 'user', content: prompt }],
      }),
    })

    const data = await res.json()
    if (!res.ok) {
      console.error('Claude API error', data)
      return json({ error: `Claude API: ${data?.error?.message ?? res.statusText}` }, 502)
    }

    const result = data.content?.find((c: { type: string }) => c.type === 'tool_use')?.input
    // Keep only well-formed questions
    const questions = (result?.questions ?? [])
      .filter((q: any) =>
        typeof q?.text === 'string' && q.text.trim() &&
        Array.isArray(q.options) && q.options.length === 4 &&
        q.options.every((o: unknown) => typeof o === 'string' && o.trim()) &&
        Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index <= 3)
      .slice(0, count)

    if (questions.length === 0) {
      return json({ error: 'Claude did not return usable questions. Try a different topic.' }, 502)
    }

    // 4. Save the quiz + questions (as the logged-in host, so RLS checks it)
    const title = String(result.title || topic).slice(0, 60)
    const { data: quiz, error: quizError } = await supabase
      .from('quizzes').insert({ title, owner_id: user.id }).select().single()
    if (quizError) throw quizError

    const rows = questions.map((q: any, i: number) => ({
      quiz_id: quiz.id,
      position: i,
      text: q.text.trim().slice(0, 300),
      time_limit: timeLimit,
      ...shuffleOptions(q.options.map((o: string) => o.trim().slice(0, 120)), q.correct_index),
    }))
    const { error: qError } = await supabase.from('questions').insert(rows)
    if (qError) throw qError

    return json({ quiz_id: quiz.id, title, count: rows.length })
  } catch (e) {
    console.error(e)
    return json({ error: e instanceof Error ? e.message : 'Something went wrong' }, 500)
  }
})
