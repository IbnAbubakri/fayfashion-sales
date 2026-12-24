import { readFileSync } from 'node:fs'
import { priceMarkup, reverseMarkup } from '../shared/pricing.js'
import { readSession } from '../shared/auth.js'
import { buildRecordsContext, loadRecords, tryRecordCommand } from '../shared/records.js'

// Bundled snapshot used when the live storefront catalogue cannot be reached.
const bundledKnowledge = JSON.parse(
  readFileSync(new URL('../knowledge.json', import.meta.url), 'utf8')
)

const CATEGORY_NAMES = {
  'back-to-school': 'Back to School',
  footwear: 'Shoes & Footwear',
  electronics: 'Electronics',
  kiddies: "Kids' Gear",
  'kitchen Appliances': 'Kitchen Appliances',
  household: 'Household',
  bag: 'Bags',
  'fashion item': 'Fashion',
  underwear: 'Underwear & Nightwear',
  jewellery: 'Jewellery & Watches',
  beauty: 'Beauty & Care',
  'cord lace': 'Cord & Lace',
}

let liveCache = { data: null, fetchedAt: 0 }

function knowledgeFromFeed(feed) {
  const products = (feed.products || []).map((p) => {
    const baseFrom = Number(p.price_from) || Number(p.price) || 0
    const rawTo = Number(p.price_to) || 0
    const websitePrice = baseFrom + priceMarkup(baseFrom)
    const item = {
      id: String(p.id),
      name: String(p.name || p.title || 'Untitled'),
      category: String(p.category || 'General'),
      websitePrice,
      actualPrice: reverseMarkup(websitePrice),
      inStock: !!p.in_stock,
    }
    const image = String(p.thumbnail || p.image || '').trim()
    if (/^https?:\/\//i.test(image)) item.image = image
    if (rawTo > baseFrom) item.websitePriceTo = rawTo + priceMarkup(rawTo)
    const tags = Array.isArray(p.tags) ? p.tags.map(String).slice(0, 2) : []
    if (tags.length) item.tags = tags
    return item
  })

  const counts = {}
  for (const p of products) {
    for (const tag of p.tags || [p.category]) {
      const key = String(tag).trim().toLowerCase()
      if (!key) continue
      counts[key] = (counts[key] || 0) + 1
    }
  }
  const categories = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([slug, count]) => ({
      slug,
      name: CATEGORY_NAMES[slug] || slug.replace(/\b\w/g, (c) => c.toUpperCase()),
      count,
    }))

  return {
    ...bundledKnowledge,
    syncedAt: feed.synced_at || null,
    totalProducts: products.length,
    categories,
    products,
  }
}

async function loadKnowledge() {
  if (liveCache.data && Date.now() - liveCache.fetchedAt < 10 * 60 * 1000) {
    return liveCache.data
  }
  let data = bundledKnowledge
  try {
    const res = await fetch('https://fayfashioncart.vercel.app/products.json', {
      headers: { 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const feed = await res.json()
    if (!Array.isArray(feed.products) || feed.products.length < 100) {
      throw new Error('Unexpected catalogue feed')
    }
    data = knowledgeFromFeed(feed)
  } catch (err) {
    console.error('[chat] Live catalogue unavailable; using bundled snapshot', err.message)
  }
  liveCache = { data, fetchedAt: Date.now() }
  return data
}

const STOPWORDS = new Set([
  'a', 'an', 'and', 'any', 'are', 'ask', 'at', 'be', 'below', 'between', 'buy', 'can',
  'cheap', 'cheaper', 'do', 'does', 'for', 'from', 'get', 'give', 'have', 'how', 'i',
  'in', 'is', 'it', 'like', 'list', 'look', 'me', 'much', 'my', 'need', 'of', 'on',
  'or', 'please', 'price', 'prices', 'product', 'products', 'show', 'some', 'sold',
  'stock', 'tell', 'the', 'there', 'to', 'under', 'up', 'want', 'what', 'which',
  'with', 'would', 'you', 'your', 'naira', 'ngn', 'over', 'above', 'least', 'most',
  'expensive', 'affordable', 'budget', 'available', 'item', 'items', 'find',
  'catalog', 'catalogue', 'many', 'sell', 'variety', 'types', 'type', 'range',
])

const CATEGORY_SYNONYMS = {
  'back-to-school': ['school', 'stationery', 'lunch', 'pencil', 'back to school'],
  footwear: ['shoe', 'shoes', 'sneaker', 'sneakers', 'slipper', 'slippers', 'sandal', 'sandals', 'heel', 'heels', 'footwear', 'boot', 'boots'],
  electronics: ['electronic', 'phone', 'charger', 'headset', 'speaker', 'dryer', 'straightner', 'straightener', 'iron', 'hair', 'gadget', 'blender'],
  kiddies: ['kid', 'kids', 'baby', 'children', 'toddler', 'toy', 'toys', 'kiddies'],
  'kitchen Appliances': ['kitchen', 'cook', 'cooking', 'appliance', 'appliances', 'airfryer', 'air fryer', 'fryer', 'microwave', 'juicer', 'mixer', 'blender', 'cooker', 'kettle', 'food warmer'],
  household: ['home', 'house', 'cleaning', 'storage', 'decor', 'bath', 'household', 'organizer', 'rack', 'curtain', 'bedding'],
  bag: ['bag', 'bags', 'tote', 'backpack', 'handbag', 'purse', 'wallet', 'lunch bag'],
  'fashion item': ['fashion', 'clothing', 'clothes', 'dress', 'shirt', 'trouser', 'jean', 'jeans', 'lace', 'wear', 'outfit', 'jacket', 'brooch', 'pin'],
  underwear: ['underwear', 'bra', 'bralet', 'lingerie', 'shapewear', 'sleepwear', 'nightwear', 'panty', 'boxer'],
  jewellery: ['jewelry', 'jewellery', 'watch', 'watches', 'earring', 'earrings', 'chain', 'necklace', 'bracelet', 'ring'],
  beauty: ['beauty', 'perfume', 'lotion', 'soap', 'cream', 'makeup', 'grooming', 'skincare', 'wax', 'oil'],
  'cord lace': ['cord', 'lace', 'cord lace'],
}

const SPELLING = {
  straightner: 'straightener',
  airfryer: 'air fryer',
  handdryer: 'hand dryer',
  dryers: 'dryer',
  blenders: 'blender',
  shoes: 'shoe',
  bags: 'bag',
  racks: 'rack',
  umbrellas: 'umbrella',
  irons: 'iron',
  clocks: 'clock',
  mirrors: 'mirror',
  bottles: 'bottle',
  towels: 'towel',
  brushes: 'brush',
  glasses: 'glass',
  chargers: 'charger',
}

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

function parseAmount(raw) {
  const cleaned = String(raw).toLowerCase().replace(/,/g, '').trim()
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*(k|m)?$/)
  if (!match) return null
  let n = Number(match[1])
  if (match[2] === 'k') n *= 1000
  if (match[2] === 'm') n *= 1000000
  return Math.round(n)
}

function parsePriceFilter(text) {
  const num = '(\\d[\\d,]*(?:\\.\\d+)?\\s*[km]?)'
  let minPrice = null
  let maxPrice = null

  const between = text.match(new RegExp(`between\\s+(?:₦|naira\\s*)?${num}\\s*(?:and|to|-)\\s*(?:₦|naira\\s*)?${num}`, 'i'))
  if (between) {
    const a = parseAmount(between[1])
    const b = parseAmount(between[2])
    if (a !== null && b !== null) {
      minPrice = Math.min(a, b)
      maxPrice = Math.max(a, b)
      return { minPrice, maxPrice }
    }
  }

  const max = text.match(new RegExp(`(?:under|below|less than|cheaper than|up to|within|max(?:imum)?|budget of|not more than)\\s*(?:₦|naira\\s*)?${num}`, 'i'))
  if (max) maxPrice = parseAmount(max[1])

  const min = text.match(new RegExp(`(?:over|above|more than|at least|min(?:imum)?)\\s*(?:₦|naira\\s*)?${num}`, 'i'))
  if (min) minPrice = parseAmount(min[1])

  return { minPrice, maxPrice }
}

function tokenize(text) {
  return String(text)
    .toLowerCase()
    .replace(/[₦$]/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((t) => SPELLING[t] || t)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
    .map((t) => (t.length > 4 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t))
}

function editDistanceAtMostOne(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else { i++; j++ }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

function tokenScore(needle, token) {
  if (needle === token) return 3
  if (token.startsWith(needle) || needle.startsWith(token)) return 2
  if (token.includes(needle) || needle.includes(token)) return 1
  if (token.length >= 6 && needle.length >= 6 && editDistanceAtMostOne(token, needle)) return 1
  return 0
}

function detectCategories(lowerText, tokens) {
  const matched = new Set()
  const compact = lowerText.replace(/[^a-z0-9\s]/g, ' ')
  for (const [slug, synonyms] of Object.entries(CATEGORY_SYNONYMS)) {
    for (const word of [slug.replace(/-/g, ' '), ...synonyms]) {
      const stem = word.replace(/s$/, '')
      const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (new RegExp(`\\b${escaped}\\w*\\b`).test(compact) || tokens.some((t) => t === stem)) {
        matched.add(slug)
        break
      }
    }
  }
  return matched
}

function buildContext(question, knowledge) {
  const lower = question.toLowerCase()
  const tokens = tokenize(question)
  const { minPrice, maxPrice } = parsePriceFilter(lower)
  const categories = detectCategories(lower, tokens)
  const wantsInStock = /\b(in stock|available|buy now|in-stock)\b/.test(lower)
  const wantsOutOfStock = /\b(out of stock|sold out)\b/.test(lower)
  const cheapest = /\b(cheapest|lowest|most affordable|budget)\b/.test(lower)
  const priciest = /\b(most expensive|highest|premium)\b/.test(lower)
  const wantsOptions = /\b(variant|colour|color|size|option)\b/.test(lower)
  const isPolicy =
    /\b(how do i|how to|steps|guide|delivery|return|refund|payment|bulk|contact|whatsapp|warranty|capital|export|sign in|login|password|record a sale|profit|balance|status rule)\b/.test(lower) &&
    !/\b(price of|cost of|how much is|show me|which product|under ₦|below ₦|between ₦)\b/.test(lower)

  if (isPolicy) {
    const ladder = (knowledge.markupLadder?.ranges || [])
      .map((r) => `${r.basePrice} → ${r.markup}`)
      .join('; ')
    const capital = knowledge.capitalGoal || {}
    const faq = Object.entries(knowledge.faq || {})
      .map(([k, v]) => `- ${k}: ${v}`)
      .join('\n')
    return {
      text: [
        `CATALOGUE: ${knowledge.totalProducts} products, synced ${knowledge.syncedAt || 'recently'}.`,
        'PRODUCT LIST: omitted — this is a policy/workflow question; answer from the rules and FAQ below.',
        '',
        `MARKUP LADDER (website price = supplier price + markup): ${ladder}`,
        `CAPITAL GOAL: ₦${Number(capital.total || 100000).toLocaleString()} total, ₦${Number(capital.weekly || 10000).toLocaleString()} weekly for ${capital.weeks || 10} weeks; ${capital.businessMoneyFormula || 'capital + allTimeProfit'}.`,
        '',
        'DASHBOARD FAQ:',
        faq,
      ].join('\n'),
    }
  }

  const products = knowledge.products || []
  const priceStockOk = (p) => {
    if (minPrice !== null && p.websitePrice < minPrice) return false
    if (maxPrice !== null && p.websitePrice > maxPrice) return false
    if (wantsInStock && !p.inStock) return false
    if (wantsOutOfStock && p.inStock) return false
    return true
  }
  const catMatch = (p) => {
    if (!categories.size) return true
    const hay = `${p.category} ${(p.tags || []).join(' ')}`.toLowerCase().replace(/-/g, ' ')
    return [...categories].some((c) => hay.includes(c.toLowerCase().replace(/-/g, ' ')))
  }

  const tokenHits = new Set()
  const scored = products.filter(priceStockOk).map((p) => {
    const nameTokens = tokenize(p.name)
    const catTokens = tokenize(`${p.category} ${(p.tags || []).join(' ')}`)
    const extraTokens = tokenize(`${p.description || ''} ${(p.options || []).join(' ')}`)
    let score = 0
    for (const q of tokens) {
      const nameHit = 4 * Math.max(0, ...nameTokens.map((t) => tokenScore(q, t)))
      const catHit = 2 * Math.max(0, ...catTokens.map((t) => tokenScore(q, t)))
      const extraHit = extraTokens.length ? Math.max(0, ...extraTokens.map((t) => tokenScore(q, t))) : 0
      if (nameHit || catHit || extraHit) tokenHits.add(q)
      score += nameHit + catHit + extraHit
    }
    if (tokens.length >= 2 && tokens.every((q) => p.name.toLowerCase().includes(q))) score += 10
    return { p, score, catBoost: catMatch(p) ? 3 : 0 }
  })

  const hasKeywords = scored.some((x) => x.score >= 4) && tokens.every((t) => tokenHits.has(t))
  const browseByCategory = categories.size > 0 && (cheapest || priciest || !hasKeywords)
  const pool = browseByCategory
    ? scored.filter((x) => x.catBoost > 0)
    : hasKeywords
      ? scored.filter((x) => x.score >= 4)
      : scored

  let ranked
  if (cheapest) ranked = [...pool].sort((a, b) => a.p.websitePrice - b.p.websitePrice)
  else if (priciest) ranked = [...pool].sort((a, b) => b.p.websitePrice - a.p.websitePrice)
  else ranked = [...pool].sort((a, b) => b.score + b.catBoost - (a.score + a.catBoost) || Number(b.p.inStock) - Number(a.p.inStock))

  const selected = ranked
    .slice(0, 18)
    .map(({ p }, i) => {
      const price = p.websitePriceTo
        ? `₦${p.websitePrice.toLocaleString()}–₦${p.websitePriceTo.toLocaleString()}`
        : `₦${p.websitePrice.toLocaleString()}`
      const parts = [
        p.name,
        `website ${price}`,
        `actual ₦${p.actualPrice.toLocaleString()}`,
        p.inStock ? 'in stock' : 'OUT OF STOCK',
        p.id,
      ]
      if (wantsOptions && p.options?.length) parts.push(`options: ${p.options.slice(0, 5).join(', ')}`)
      return `${i === 0 && hasKeywords ? '- [BEST MATCH] ' : '- '}${parts.join(' | ')}`
    })
    .join('\n')

  const filters = [
    minPrice !== null ? `min website ₦${minPrice.toLocaleString()}` : '',
    maxPrice !== null ? `max website ₦${maxPrice.toLocaleString()}` : '',
    browseByCategory && categories.size ? `categories: ${[...categories].join(', ')}` : '',
    wantsInStock ? 'in stock only' : '',
    wantsOutOfStock ? 'out of stock only' : '',
  ].filter(Boolean)

  const categorySummary = (knowledge.categories || [])
    .map((c) => `${c.name} (${c.count})`)
    .join(', ')

  const ladder = (knowledge.markupLadder?.ranges || [])
    .map((r) => `${r.basePrice} → ${r.markup}`)
    .join('; ')
  const capital = knowledge.capitalGoal || {}
  const faq = Object.entries(knowledge.faq || {})
    .filter(([key]) => ['delivery', 'payment', 'bulkDiscount', 'manualProduct', 'salesDashboard'].includes(key))
    .map(([k, v]) => `- ${k}: ${v}`)
    .join('\n')

  return {
    text: [
      `CATALOGUE: ${knowledge.totalProducts} products, synced ${knowledge.syncedAt || 'recently'}.`,
      `CATEGORIES (product counts): ${categorySummary}`,
      filters.length ? `ACTIVE FILTERS: ${filters.join('; ')}` : '',
      hasKeywords
        ? `MATCHING PRODUCTS: ${pool.length}; ranked by relevance to the exact item asked. Lead with the [BEST MATCH] line.`
        : `MATCHING PRODUCTS: ${pool.length} (showing the most relevant ${Math.min(18, pool.length)} below; website price = customer price, actual price = supplier/cost price):`,
      !hasKeywords && tokens.length ? 'NOTE: No exact product-name match; these are the closest available matches.' : '',
      selected || '(no products match these filters)',
      '',
      `MARKUP LADDER (website price = supplier price + markup): ${ladder}`,
      `CAPITAL GOAL: ₦${Number(capital.total || 100000).toLocaleString()} total, ₦${Number(capital.weekly || 10000).toLocaleString()} weekly for ${capital.weeks || 10} weeks; ${capital.businessMoneyFormula || 'capital + allTimeProfit'}.`,
      '',
      'DASHBOARD FAQ:',
      faq,
    ]
      .filter(Boolean)
      .join('\n'),
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  if (!readSession(req)) {
    return res.status(401).json({ error: 'Please sign in to use the sales assistant.' })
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
  const knowledge = await loadKnowledge()

  let records
  try {
    records = await loadRecords()
  } catch (err) {
    console.error('[chat] Failed to load sales records', err)
    return res.status(503).json({ error: 'I could not load your sales records right now. Please try again shortly.' })
  }

  // Deterministic recording path: actually inserts sales/capital into the database.
  try {
    const recorded = await tryRecordCommand(lastQuestion, knowledge)
    if (recorded) {
      return res.status(200).json({ reply: recorded.reply, products: [], action: recorded.action })
    }
  } catch (err) {
    console.error('[chat] Failed to record entry', err)
    return res.status(500).json({ error: err?.message || 'Could not save that record.' })
  }

  const recordsContext = buildRecordsContext(records)
  const isRecordsQuery =
    /\b(who owes|owing|owes me|owed|debt|debtor|unpaid customers|unpaid|partial payment|inflow|outflow|cash.?flow|net cash|total (?:sales|profit|capital|revenue|collected|outstanding)|how much (?:is )?owed|business money|capital (?:progress|added|so far|total)|profit so far|recent sales|sales record|my records)\b/i.test(lastQuestion) &&
    !/\b(price of|under ₦|below ₦|between ₦|category|show me (?:some |a few )?(?:available )?(?:products|items|bags|shoes|dresses))\b/i.test(lastQuestion)
  const { text } = isRecordsQuery
    ? { text: 'PRODUCT LIST: omitted — this is a records question; answer from the LIVE SALES & CAPITAL RECORDS above.' }
    : buildContext(lastQuestion, knowledge)
  const systemPrompt = `You are the FayFashionCart sales admin assistant for the private sales dashboard. You have the full ${knowledge.totalProducts}-product catalogue with both customer (website) prices and supplier (actual) prices, AND the admin's real sales and capital records.

=== Cashflow & accounting rules (never violate these) ===
- INFLOW = money received: customer collections (sum of amount_paid) + capital contributions. Capital is owner money coming in, NOT sales revenue and NOT profit.
- OUTFLOW = money spent on goods sold: supplier/actual cost (sum of actual_price × quantity).
- NET CASHFLOW = total inflow − total outflow. SALES PROFIT = customer collections − outflow. BUSINESS MONEY = capital + sales profit (equals net cashflow).
- OUTSTANDING (money still owed to the business, future expected inflow) = sales value − customer collections = sum of balance_due.
- Per-sale: website_total = website_price × quantity; actual_total = actual_price × quantity; balance_due = max(0, website_total − amount_paid); profit = amount_paid − actual_total.
- Always quote the exact pre-computed numbers under "CASHFLOW MATH" and "UNPAID CUSTOMERS" in the grounded data. Never recompute large sums mentally, never round differently, and never invent a customer or balance.

=== Core rules (never violate these) ===
- Profit = amount_paid − actual_total (per-item: actual_total = actual_price × quantity).
- website_total = website_price × quantity; Balance = max(0, website_total − amount_paid).
- Status: Paid if amount_paid ≥ website_total; Partial if 0 < amount_paid < website_total; Unpaid if amount_paid = 0.
- Customer name is required whenever a balance remains (> ₦0).
- Capital goal: ₦100,000 total (₦10,000 weekly × 10 weeks). Business money = capital + all-time profit. Capital is never counted as sales profit.
- Per-item prices are auto-filled from the catalog using the markup ladder, and can be overridden for customer discounts. Prices in the grounded data are in ₦.
- If a product is not in the catalogue, the admin can still record it with "Manual: <ID>" by entering the product name/ID, website price and actual price manually.

=== Dashboard workflows ===
- Sign in: admin username + password; session lasts 12 hours in an HttpOnly cookie. Sign out clears the session.
- Record a sale: Record Sale → search the product (or type any ID/name for manual entry) → pick a variant if offered → confirm website price, actual price, quantity and amount paid → customer name required if balance > 0 → Save.
- Edit or delete: open a sale in the table to change product, date, payment details or quantity, or delete it.
- Capital: add each ₦10,000 contribution as its own dated capital entry with source and optional note; entries can be edited or deleted.
- Export CSV: includes customer names and outstanding balances. Filter by date, product or payment status first if needed.
- Troubleshooting "sale won't save": check sign-in (401 gating), valid numeric prices, integer quantity ≥ 1, customer name when balance > 0, or use manual entry if the product is absent.

=== Strict rules ===
- Quote prices ONLY from the grounded catalogue below (do not invent products or prices). Distinguish website price from actual price clearly.
- For an exact item lookup ("How much is X?", "price of X"), ALWAYS lead with the [BEST MATCH] line's exact name, ID, website price, actual price and stock status. Never print the literal "[BEST MATCH]" label in your reply.
- For product/price questions, use ACTIVE FILTERS and MATCHING PRODUCTS count, then cite up to 5 matching items with ID and both prices.
- Format replies for easy reading:
  - Start with one short sentence that directly answers the question.
  - Then put matching products as a bullet list (one product per line): "- **Product name** (ID) — website ₦X / actual ₦Y (in stock/OUT OF STOCK)".
  - If relevant, end with one short action tip (e.g. record sale / check stock).
- Text-only assistant: NEVER show, offer, or refer to product pictures/photos/image cards, and never paste image URLs.

=== Grounded data ===
${recordsContext}

=== Product catalogue ===
${text}`

  const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b'
  const requestBody = (maxTokens, disableThinking = false) => ({
    model,
    messages: [{ role: 'system', content: systemPrompt }, ...messages],
    temperature: 0.2,
    top_p: 0.95,
    max_tokens: maxTokens,
    ...(disableThinking ? { chat_template_kwargs: { enable_thinking: false } } : {}),
  })

  async function callModel(maxTokens, disableThinking) {
    const nvidiaRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody(maxTokens, disableThinking)),
      signal: AbortSignal.timeout(25000),
    })

    if (!nvidiaRes.ok) {
      const detail = await nvidiaRes.text().catch(() => '')
      const err = new Error(`NVIDIA ${nvidiaRes.status}`)
      err.status = nvidiaRes.status
      err.detail = detail
      throw err
    }

    const data = await nvidiaRes.json()
    const msg = data.choices?.[0]?.message || {}
    const reply = (msg.content || '').trim()
    return { reply, finishReason: data.choices?.[0]?.finish_reason, msg }
  }

  try {
    // First attempt: normal reply budget. Some models emit reasoning first; if the
    // answer is empty we retry once with thinking disabled so tokens go to content.
    let result = await callModel(700, false)
    if (!result.reply) {
      console.warn('[chat] Empty content, retrying with thinking disabled', {
        finishReason: result.finishReason,
        hasReasoning: !!(result.msg?.reasoning_content || result.msg?.reasoning),
      })
      result = await callModel(900, true)
    }

    const reply = (result.reply || '').trim()
    if (!reply) {
      console.error('[chat] Empty reply from NVIDIA', result.finishReason)
      return res.status(502).json({ error: 'I could not generate a reply. Please try again.' })
    }
    return res.status(200).json({ reply })
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      console.error('[chat] NVIDIA request timed out')
      return res.status(504).json({ error: 'The chat is taking too long to respond. Please try again.' })
    }
    if (err?.status) {
      console.error('[chat] NVIDIA API error', err.status, err.detail)
      const error =
        err.status === 401 || err.status === 403
          ? 'Chat authentication failed — check NVIDIA_API_KEY.'
          : 'Chat service is temporarily unavailable. Please try again shortly.'
      return res.status(502).json({ error })
    }
    console.error('[chat] Unexpected error', err)
    return res.status(500).json({ error: 'Chat service error. Please try again later.' })
  }
}
