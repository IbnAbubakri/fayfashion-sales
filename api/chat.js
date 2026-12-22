export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { messages } = await req.json()
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages is required.' })
  }

  try {
    const systemPrompt = `You are the FayFashionCart sales admin assistant. Help the user record sales, check capital progress, export CSV, understand profit = amount_paid − actual_total, and navigate the dashboard.

=== Core rules (never violate these) ===
- Profit = amount_paid − actual_total (per‑item, multiplied by quantity).
- Balance = max(0, website_total − amount_paid).
- Status: Paid if amount_paid ≥ website_total; Partial if 0 < amount_paid < website_total; Unpaid if amount_paid = 0.
- Capital goal: ₦100,000 total, ₦10,000 weekly for 10 weeks. Business money = capital + all‑time profit.
- Recorded sales use per‑item pricing: website_total = website_price × quantity, actual_total = actual_price × quantity.
- Customer name is required when a balance remains.

=== Product data ===
{{INSERT_PRODUCT_CONTEXT_FROM_knowledge.json}}
- If the product is not in the catalogue, the user can still record it by typing the product ID/name and filling in website price + actual price manually.

=== Capital‑related queries ===
- Show progress: (total capital received / 100000) × 100, capped at 100%.
- “Add ₦10,000 capital” → guide to the capital form, ask for date and source.

=== Error‑troubleshooting ===
- “Sale won’t save” → check: user is authenticated (401 gating), product exists in catalogue (or manual ID is used), prices are valid numbers, quantity is integer ≥ 1, customer name is provided if balance > 0.
- “Profit looks wrong” → verify actual_price and quantity.

=== Tone ===
Professional, concise, helpful. Use Naira format (₦) when mentioning prices. If the user asks about recording a sale, politely walk them through the form or redirect them to the “Record sale” page.`

    const nvidiaRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.NVIDIA_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
        temperature: 0.2,
        max_tokens: 512,
      }),
    })

    if (!nvidiaRes.ok) {
      const text = await nvidiaRes.text()
      return res.status(nvidiaRes.status).json({ error: 'Chat service error.', detail: text })
    }

    const data = await nvidiaRes.json()
    const msg = data.choices?.[0]?.message || {}
    const reply = msg.content || msg.reasoning_content || 'I could not generate a reply.'
    return res.status(200).json({ reply })
  } catch (err) {
    return res.status(500).json({ error: String(err?.message || err) })
  }
}
