// Grounded access to the admin's real sales and capital records, plus
// deterministic parsing for recording sales/capital from chat.
import {
  ensureTable, getSql, normalizeCapital, normalizeInsert, publicCapital, publicSale,
} from './db.js'
import { businessMoney } from './pricing.js'

const N = (v) => Math.round(Number(v) || 0)
export const formatNaira = (v) => `${N(v) < 0 ? '-' : ''}₦${Math.abs(N(v)).toLocaleString('en-NG')}`

const STOPWORDS = new Set([
  'a', 'an', 'and', 'at', 'bought', 'buy', 'by', 'capital', 'collected', 'customer',
  'date', 'deposit', 'for', 'from', 'is', 'log', 'new', 'note', 'of', 'on', 'paid',
  'payment', 'please', 'product', 'qty', 'quantity', 'record', 'sale', 'save', 'sell',
  'sold', 'the', 'to', 'was', 'with', 'add', 'enter', 'amount', 'client', 'name',
  'website', 'actual', 'price', 'today', 'yesterday',
])

function todayISO(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000)
  return d.toISOString().slice(0, 10)
}

function parseDate(text) {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/)
  if (iso) return iso[1]
  if (/\btoday\b/i.test(text)) return todayISO()
  if (/\byesterday\b/i.test(text)) return todayISO(-1)
  return ''
}

function parseAmountToken(raw) {
  const m = String(raw || '').toLowerCase().replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\s*(k)?$/)
  if (!m) return null
  return Math.round(Number(m[1]) * (m[2] ? 1000 : 1))
}

export async function loadRecords() {
  await ensureTable()
  const [saleRows, capitalRows] = await Promise.all([
    getSql()`SELECT * FROM sales ORDER BY sale_date DESC, id DESC`,
    getSql()`SELECT * FROM capital ORDER BY contribution_date DESC, id DESC`,
  ])
  return { sales: saleRows.map(publicSale), capital: capitalRows.map(publicCapital) }
}

export function buildCashflow({ sales, capital }) {
  const salesValue = sales.reduce((s, x) => s + N(x.website_total), 0)
  const collected = sales.reduce((s, x) => s + N(x.amount_paid), 0)
  const outstanding = sales.reduce((s, x) => s + N(x.balance_due), 0)
  const goodsCost = sales.reduce((s, x) => s + N(x.actual_total), 0)
  const capitalIn = capital.reduce((s, x) => s + N(x.amount), 0)
  const profit = collected - goodsCost
  const totalInflow = collected + capitalIn
  const totalOutflow = goodsCost
  const netCashflow = totalInflow - totalOutflow
  const businessMoney = capitalIn + profit
  return {
    salesValue, collected, outstanding, goodsCost, capitalIn,
    profit, totalInflow, totalOutflow, netCashflow, businessMoney,
  }
}

export function buildRecordsContext({ sales, capital }) {
  const c = buildCashflow({ sales, capital })
  const counts = { paid: 0, partial: 0, unpaid: 0 }
  for (const s of sales) if (counts[s.payment_status] !== undefined) counts[s.payment_status]++

  // Group outstanding balances by customer (case-insensitive). This is the
  // authoritative "unpaid customers" list — includes partial and fully unpaid.
  const byCustomer = new Map()
  for (const s of sales) {
    if (N(s.balance_due) <= 0 || !String(s.customer_name || '').trim()) continue
    const key = String(s.customer_name).trim().toLowerCase()
    const entry = byCustomer.get(key) || {
      customer: String(s.customer_name).trim(), totalDue: 0, sales: [],
    }
    entry.totalDue += N(s.balance_due)
    entry.sales.push(s)
    byCustomer.set(key, entry)
  }
  const debtors = [...byCustomer.values()].sort((a, b) => b.totalDue - a.totalDue)

  const debtorLines = debtors.slice(0, 60).map((d, i) => {
    const items = d.sales.slice(0, 8)
      .map((s) => `#${s.id} ${s.sale_date} ${s.product_name}${s.quantity > 1 ? ` ×${s.quantity}` : ''} (value ${formatNaira(s.website_total)}, paid ${formatNaira(s.amount_paid)}, owes ${formatNaira(s.balance_due)})`)
      .join('; ')
    return `${i + 1}. **${d.customer}** — owes ${formatNaira(d.totalDue)} across ${d.sales.length} sale(s): ${items}`
  }).join('\n')

  const recentLines = sales.slice(0, 30).map((s) => {
    return `- #${s.id} | ${s.sale_date} | ${s.product_name}${s.quantity > 1 ? ` ×${s.quantity}` : ''} | customer: ${s.customer_name || '(none)'} | website_total: ${formatNaira(s.website_total)} | paid: ${formatNaira(s.amount_paid)} | balance_due: ${formatNaira(s.balance_due)} | status: ${s.payment_status} | actual_total: ${formatNaira(s.actual_total)} | profit: ${formatNaira(s.profit)}`
  }).join('\n')

  const capitalLines = capital.slice(0, 12).map((x) => {
    return `- #${x.id} | ${x.contribution_date} | ${formatNaira(x.amount)} | source: ${x.source || '(none)'}${x.note ? ` | note: ${x.note}` : ''}`
  }).join('\n')

  return [
    '=== LIVE SALES & CAPITAL RECORDS (from the database — authoritative) ===',
    `TOTAL SALES: ${sales.length} (Paid: ${counts.paid}, Partial: ${counts.partial}, Unpaid: ${counts.unpaid})`,
    `TOTAL SALES VALUE (expected customer inflow): ${formatNaira(c.salesValue)}`,
    '',
    '=== CASHFLOW MATH (exact — quote these figures, never recompute by hand) ===',
    `INFLOW FROM CUSTOMERS (sum of amount_paid on all sales): ${formatNaira(c.collected)}`,
    `INFLOW FROM CAPITAL (sum of capital contributions): ${formatNaira(c.capitalIn)}`,
    `TOTAL INFLOW (customer collections + capital): ${formatNaira(c.totalInflow)}`,
    `OUTFLOW (supplier/actual cost of goods sold = sum of actual_price × quantity): ${formatNaira(c.totalOutflow)}`,
    `NET CASHFLOW (total inflow − outflow): ${formatNaira(c.netCashflow)}`,
    `SALES PROFIT (customer collections − outflow): ${formatNaira(c.profit)}`,
    `BUSINESS MONEY (capital + sales profit): ${formatNaira(c.businessMoney)}`,
    `OUTSTANDING BALANCES (future expected inflow = sales value − collections): ${formatNaira(c.outstanding)}`,
    `CHECK: ${formatNaira(c.collected)} + ${formatNaira(c.outstanding)} = ${formatNaira(c.salesValue)}; ${formatNaira(c.capitalIn)} + ${formatNaira(c.profit)} = ${formatNaira(c.businessMoney)}`,
    'PER-SALE RULES: website_total = website_price × quantity; actual_total = actual_price × quantity; balance_due = max(0, website_total − amount_paid); profit = amount_paid − actual_total; status = Paid (balance_due = 0), Partial (0 < amount_paid < website_total), Unpaid (amount_paid = 0).',
    'Capital is an INFLOW of owner money, NOT sales revenue and NOT profit; profit comes only from customer collections minus the cost of goods sold.',
    '',
    `UNPAID CUSTOMERS — EVERYONE WITH A BALANCE > ₦0 (${debtors.length} customer(s), total owed ${formatNaira(c.outstanding)}):`,
    debtorLines || '(none — every customer with a recorded name has paid in full)',
    '',
    'RECENT SALES (newest first):',
    recentLines || '(no sales recorded yet)',
    '',
    'RECENT CAPITAL ENTRIES:',
    capitalLines || '(no capital entries yet)',
    '',
    'RECORDING RULES:',
    '- To answer "who owes me", "unpaid customers", "list of debtors", "how much is owed", "inflow", "outflow", "profit", "capital", or "totals", quote ONLY the figures and names above (exact ₦ amounts, sale IDs, dates). Never invent a customer, balance, or calculation.',
    '- If the user wants to ADD/RECORD a sale or capital entry, give them this exact format if details are missing:',
    '  "record sale | product: <name or ID> | customer: <name> | paid: <amount> | qty: <number> | date: YYYY-MM-DD"',
    '  or "add capital | amount: <amount> | date: YYYY-MM-DD | source: <optional>"',
    '- Tell them you can record it directly from chat when they send the details, or they can use the Record Sale form in the dashboard.',
    '- NEVER mention or offer product pictures/photos — this assistant is text-only.',
  ].join('\n')
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[₦$]/g, ' ')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((t) => (t.length > 4 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t))
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
}

function bestProductMatch(text, products) {
  const cleaned = String(text || '')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/(?:₦|naira\s*)?\b[\d,]+(?:\.\d+)?\s*k?\b/gi, ' ')
  const query = tokenize(cleaned)
  if (!query.length) return { product: null, score: 0 }
  let best = { product: null, score: 0 }
  for (const p of products) {
    const hay = tokenize(`${p.name} ${p.id} ${p.category || ''}`)
    let score = 0
    let hits = 0
    for (const q of query) {
      const hit = Math.max(0, ...hay.map((t) => (t === q ? 3 : t.startsWith(q) || q.startsWith(t) ? 2 : t.includes(q) || q.includes(t) ? 1 : 0)))
      if (hit) hits++
      score += hit
    }
    if (hits === query.length) score += 6
    if (score > best.score) best = { product: p, score }
  }
  return best
}

function extractFields(text) {
  const fields = {}
  let rest = text

  // Key=value syntax: "product: ... | customer: ... | paid: ..."
  const kv = /\b(product|customer|client|paid|amount.paid|qty|quantity|date|website.price|actual.price|amount|source|note)\s*[:=]\s*([^,;|\n]+)/gi
  rest = rest.replace(kv, (_, rawKey, value) => {
    const key = rawKey.toLowerCase().replace(/\s+/g, '_').replace('amount_paid', 'paid')
    fields[key] = value.trim()
    return ' '
  })

  // Dates
  if (!fields.date) {
    const d = parseDate(rest)
    if (d) fields.date = d
  }

  // Quantity: "qty 2", "2 units", "x2"
  if (!fields.qty && !fields.quantity) {
    const q = rest.match(/\b(?:qty|quantity)\s*[:#]?\s*(\d+)\b/i)
      || rest.match(/\b(\d+)\s*(?:units?|items?|pieces?|pcs)\b/i)
      || rest.match(/\bx\s*(\d+)\b/i)
    if (q) fields.qty = q[1]
  }

  // Amount paid
  if (!fields.paid) {
    const p = rest.match(/\b(?:paid|payment|deposit|collected)\s*(?:₦|naira\s*)?([\d,]+(?:\.\d+)?)\s*(k)?\b/i)
      || rest.match(/(?:₦|naira\s*)([\d,]+(?:\.\d+)?)\s*(k)?\b/i)
    if (p) fields.paid = parseAmountToken(p[1] + (p[2] || ''))
  }

  // Customer name
  if (!fields.customer && !fields.client) {
    const c = rest.match(/\b(?:customer|client)\s*[:=]?\s*([A-Za-z][A-Za-z .'-]{1,40}?)(?=\s*(?:,|\||;|$|\b(?:paid|qty|quantity|date|website|actual|note|on\s+\d|for\s+)\b))/i)
      || rest.match(/\bfor\s+([A-Za-z][A-Za-z .'-]{1,40}?)(?=\s*(?:,|\||;|$|\b(?:paid|qty|quantity|date|website|actual|note|on\s+\d)\b))/i)
      || rest.match(/\b([A-Za-z][A-Za-z .'-]{1,40}?)\s+bought\b/i)
    if (c) fields.customer = c[1].trim()
  }

  return { fields, rest }
}

const SALE_EXAMPLE = 'Example: `record sale | product: 6L Silver Crest Air Fryer | customer: Aisha | paid: 20000 | qty: 1 | date: 2026-12-24`'

function askForDetails(missing, suggestions = '') {
  return {
    reply: [
      `I can record that for you, but I need ${missing.join(' and ')} first.`,
      SALE_EXAMPLE,
      suggestions,
    ].filter(Boolean).join('\n\n'),
    action: null,
  }
}

async function addSale(text, knowledge) {
  const { fields, rest } = extractFields(text)
  const products = knowledge.products || []
  const chosen = fields.product
    ? bestProductMatch(fields.product, products)
    : bestProductMatch(rest, products)

  if (!chosen.product || chosen.score < 4) {
    const top = [...products]
      .sort((a, b) => Number(b.inStock) - Number(a.inStock) || a.name.localeCompare(b.name))
      .slice(0, 3)
      .map((p) => `- ${p.name} (${p.id}) — ${formatNaira(p.websitePrice)}`)
      .join('\n')
    return askForDetails(['a clearer product name or ID'], `Popular items:\n${top}`)
  }

  const product = chosen.product
  const paidMatch = rest.match(/\b(?:paid|payment|deposit|collected)\s*(?:₦|naira\s*)?([\d,]+(?:\.\d+)?)\s*(k)?\b/i)
  const paid = fields.paid !== undefined
    ? parseAmountToken(String(fields.paid))
    : paidMatch ? parseAmountToken(paidMatch[1] + (paidMatch[2] || '')) : null
  if (paid === null || Number.isNaN(paid)) return askForDetails(['the amount paid (use 0 if unpaid)'])

  const saleDate = parseDate(fields.date || rest) || todayISO()
  const websitePrice = fields.website_price ? parseAmountToken(fields.website_price) : product.websitePrice
  const actualPrice = fields.actual_price ? parseAmountToken(fields.actual_price) : product.actualPrice
  const customerName = (fields.customer || fields.client || '').trim()

  let normalized
  try {
    normalized = normalizeInsert({
      saleDate,
      productId: product.id,
      productName: product.name,
      customerName,
      quantity: fields.qty || fields.quantity || 1,
      amountPaid: paid,
      websitePrice,
      actualPrice,
      note: fields.note || '',
    }, products)
  } catch (err) {
    return {
      reply: `${err.message}\n\n${SALE_EXAMPLE}`,
      action: null,
    }
  }

  const rows = await getSql()`
    INSERT INTO sales (sale_date, product_id, product_name, variant_id, variant_label, customer_name, website_price, actual_price, amount_paid, profit, quantity, note)
    VALUES (${normalized.saleDate}, ${normalized.productId}, ${normalized.productName}, ${normalized.variantId}, ${normalized.variantLabel}, ${normalized.customerName}, ${normalized.websitePrice}, ${normalized.actualPrice}, ${normalized.amountPaid}, ${normalized.profit}, ${normalized.quantity}, ${normalized.note})
    RETURNING *
  `
  const sale = publicSale(rows[0])
  return {
    reply: [
      `✅ Sale #${sale.id} recorded: **${sale.product_name}** ×${sale.quantity} on ${sale.sale_date}${sale.customer_name ? ` for ${sale.customer_name}` : ''}.`,
      `Website total ${formatNaira(sale.website_total)} · Paid ${formatNaira(sale.amount_paid)} · Balance ${formatNaira(sale.balance_due)} (${sale.payment_status}) · Profit ${formatNaira(sale.profit)}.`,
    ].join('\n'),
    action: { type: 'sale_created', sale },
  }
}

async function addCapital(text) {
  const { fields, rest } = extractFields(text)
  const rawAmount = fields.amount !== undefined ? fields.amount
    : (rest.match(/(?:₦|naira\s*)?([\d,]+(?:\.\d+)?)\s*(k)?\b/i) || [])[0]
  const amount = parseAmountToken(String(rawAmount || '').replace(/[^0-9.,k]/gi, ''))
  if (amount === null || !amount) {
    return { reply: `How much capital are you adding?\nExample: \`add capital | amount: 10000 | date: ${todayISO()} | source: Business owner\``, action: null }
  }
  const contributionDate = parseDate(fields.date || rest) || todayISO()
  let normalized
  try {
    normalized = normalizeCapital({
      contributionDate,
      amount,
      source: fields.source || '',
      note: fields.note || '',
    })
  } catch (err) {
    return { reply: err.message, action: null }
  }
  const rows = await getSql()`
    INSERT INTO capital (contribution_date, amount, source, note)
    VALUES (${normalized.contributionDate}, ${normalized.amount}, ${normalized.source}, ${normalized.note})
    RETURNING *
  `
  const entry = publicCapital(rows[0])
  return {
    reply: `✅ Capital entry #${entry.id} recorded: ${formatNaira(entry.amount)} on ${entry.contribution_date} (source: ${entry.source}).`,
    action: { type: 'capital_created', entry },
  }
}

function isHowToQuestion(text) {
  return (/\b(how (?:do|can) i|how to|steps|guide|what (?:do|is|are)|where|explain|can you help|tell me how)\b/.test(text)
    || (text.includes('?') && !/[:=]|\|/.test(text)))
}

export function isSaleCommand(text) {
  if (isHowToQuestion(text)) return false
  return /^(?:please\s+)?(?:record|add|log|create|enter|save|new)\b[^.!?\n]{0,40}\bsale\b|\b(?:i\s+)?sold\b|\bproduct\s*[:=]/i.test(text)
}

export function isCapitalCommand(text) {
  if (isHowToQuestion(text)) return false
  return /^(?:please\s+)?(?:add|log|record|contribute)\b[^.!?\n]{0,40}\bcapital\b|\bcapital\s+(?:contribution|entry)\b|\bamount\s*[:=]/i.test(text)
}

export async function tryRecordCommand(text, knowledge) {
  if (isCapitalCommand(text) && !isSaleCommand(text)) return addCapital(text)
  if (isSaleCommand(text)) return addSale(text, knowledge)
  return null
}
