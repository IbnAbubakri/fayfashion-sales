import { readFileSync } from 'node:fs'

const knowledge = JSON.parse(
  readFileSync(new URL('../knowledge.json', import.meta.url), 'utf8')
)

async function parseBody(req) {
  // Vercel Node.js serverless functions pre-parse the body into req.body.
  // Support raw streams and Web Request objects too, so the route works in any runtime.
  if (req.body !== undefined && req.body !== null) {
    return typeof req.body === 'string' ? JSON.parse(req.body) : req.body
  }
  if (typeof req.json === 'function') return req.json()

  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages)) return []
  return messages
    .filter(
      (m) =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim()
    )
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 2000) }))
}

function buildContext(question) {
  const tokens = question
    .toLowerCase()
    .split(/[^a-z0-9₦]+/i)
    .filter((t) => t.length >= 3)

  const products = (knowledge.products || []).map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    websitePrice: p.websitePrice,
    actualPrice: p.actualPrice,
    inStock: p.inStock,
  }))

  const scored = products
    .map((p) => {
      const haystack = `${p.name} ${p.category} ${p.id}`.toLowerCase()
      return { p, score: tokens.reduce((n, t) => n + (haystack.includes(t) ? 1 : 0), 0) }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)

  const selected = (scored.length ? scored.map((x) => x.p) : products).slice(0, 15)
  const faq = Object.entries(knowledge.faq || {})
    .map(([k, v]) => `- ${k}: ${v}`)
    .join('\n')
  const ladder = Object.entries(knowledge.markupLadder || {})
    .map(([k, v]) => `- ${k}: ${v}`)
    .join('\n')
  const capital = knowledge.capitalGoal
    ? JSON.stringify(knowledge.capitalGoal)
    : ''

  return [
    `Catalogue (prices in ₦):\n${JSON.stringify(selected)}`,
    faq ? `FAQ:\n${faq}` : '',
    ladder ? `Markup ladder:\n${ladder}` : '',
    capital ? `Capital goal: ${capital}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  let payload
  try {
    payload = await parseBody(req)
  } catch (err) {
    console.error('[chat] Invalid request body', err)
    return res.status(400).json({ error: 'Invalid JSON body.' })
  }

  const messages = normalizeMessages(payload?.messages)
  if (messages.length === 0) {
    return res.status(400).json({ error: 'messages is required.' })
  }

  const apiKey = (process.env.NVIDIA_API_KEY || '').trim()
  if (!apiKey) {
    console.error('[chat] NVIDIA_API_KEY is not configured')
    return res.status(500).json({ error: 'Chat is temporarily unavailable (API key not configured).' })
  }

  const lastQuestion = [...messages].reverse().find((m) => m.role === 'user')?.content || ''
  const systemPrompt = `You are the FayFashionCart sales admin assistant. Help the user record sales, check capital progress, export CSV, understand profit = amount_paid − actual_total, and navigate the dashboard.

=== Core rules (never violate these) ===
- Profit = amount_paid − actual_total (per-item, multiplied by quantity).
- Balance = max(0, website_total − amount_paid).
- Status: Paid if amount_paid ≥ website_total; Partial if 0 < amount_paid < website_total; Unpaid if amount_paid = 0.
- Capital goal: ₦100,000 total, ₦10,000 weekly for 10 weeks. Business money = capital + all-time profit.
- Recorded sales use per-item pricing: website_total = website_price × quantity, actual_total = actual_price × quantity.
- Customer name is required when a balance remains.

=== Grounded data ===
${buildContext(lastQuestion)}
- If the product is not in the catalogue, the user can still record it by typing the product ID/name and filling in website price + actual price manually.

=== Capital-related queries ===
- Show progress: (total capital received / 100000) × 100, capped at 100%.
- "Add ₦10,000 capital" → guide to the capital form, ask for date and source.

=== Error-troubleshooting ===
- "Sale won't save" → check: user is authenticated (401 gating), product exists in catalogue (or manual ID is used), prices are valid numbers, quantity is integer ≥ 1, customer name is provided if balance > 0.
- "Profit looks wrong" → verify actual_price and quantity.

=== Tone ===
Professional, concise, helpful. Use Naira format (₦) when mentioning prices. If the user asks about recording a sale, politely walk them through the form or redirect them to the "Record sale" page.`

  try {
    const nvidiaRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b',
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
        temperature: 0.2,
        max_tokens: 1536,
      }),
    })

    if (!nvidiaRes.ok) {
      const detail = await nvidiaRes.text()
      console.error('[chat] NVIDIA API error', nvidiaRes.status, detail)
      const error =
        nvidiaRes.status === 401 || nvidiaRes.status === 403
          ? 'Chat authentication failed — check NVIDIA_API_KEY.'
          : 'Chat service is temporarily unavailable. Please try again shortly.'
      return res.status(502).json({ error })
    }

    const data = await nvidiaRes.json()
    const msg = data.choices?.[0]?.message || {}
    const reply = (msg.content || '').trim()
    if (!reply) {
      console.error('[chat] Empty reply from NVIDIA', data.choices?.[0]?.finish_reason)
      return res.status(502).json({ error: 'I could not generate a reply. Please try again.' })
    }
    return res.status(200).json({ reply })
  } catch (err) {
    console.error('[chat] Unexpected error', err)
    return res.status(500).json({ error: 'Chat service error. Please try again later.' })
  }
}
