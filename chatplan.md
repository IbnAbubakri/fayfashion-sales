# Chatbot Implementation Plan

**Project:** FayFashionCart — Chatbot for both the Market Storefront and the Record (Sales) Dashboard  
**Owner:** faaruq  
**Date:** 2026-12-22  
**NVIDIA API Key:** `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` (already set in both projects)

---

## 1. Goals

| Website | Chatbot Persona | Core Capabilities |
|---|---|---|
| **Market** (`https://fayfashioncart.com.ng`) | Shopper-facing assistant | Product discovery by price/category, FAQ on delivery/supplier/warranty, bulk-discount prompts, lead capture (email opt-in), redirect to dashboard for “record a sale”. |
| **Record** (`https://record.fayfashioncart.com.ng`) | Admin-facing assistant | Walk new admins through recording a sale, explain profit = amount_paid − actual_total, check capital progress toward ₦100,000, quick CSV export, filter records by date/payment status, troubleshoot common errors (auth, product not in catalogue, price format). |

---

## 2. Technical Architecture

```
+----------------------+       +--------------------------+
|  Market Website      |       |  Record Website          |
|  (Vercel + React)    |       |  (Vercel + React)        |
|  /api/chat (POST)    |------>|  /api/chat (POST)        |
|  AI SDK / Fetch      |       |  AI SDK / Fetch          |
|  Chat Widget (bubble)|       |  Chat Widget (overlay)   |
+----------------------+       +--------------------------+
         |                           |
         v                           v
+----------------------+       +--------------------------+
|  NVIDIA API Center   |       |  NVIDIA API Center       |
|  model: nemotron /   |       |  model: nemotron /       |
|  mistral-7b-instruct |       |  mistral-7b-instruct    |
+----------------------+       +--------------------------+
```

- **Each project** gets its own `/api/chat` route (Next.js App Router or Pages).
- The route forwards the user’s messages to `https://api.nvidia.com/v1/chat/completions` using the existing `NVIDIA_API_KEY`.
- **Optional RAG** (see Section 4) can ground answers in your product catalogue, markup ladder, and capital‑goal data without extra per‑token cost.

---

## 3. Implementation Steps

| # | Task | Project | Details |
|---|---|---|---|
| 1 | **Verify NVIDIA key works** | Both | Run `curl -X POST https://api.nvidia.com/v1/chat/completions -H "Authorization: Bearer $NVIDIA_API_KEY" -H "Content-Type: application/json" -d '{"model":"nvidia/nemotron","messages":[{"role":"user","content":"Hi"}],"max_tokens":100}'` |
| 2 | **Add `/api/chat` route** | `fayfashion-sales` | Create `app/api/chat/route.js` (or `pages/api/chat.js`) that calls NVIDIA API, with a system prompt grounded in your data (see Section 4). |
| 3 | **Add `/api/chat` route** | `FayFashionCart` | Same as #2, but with a shopper‑facing system prompt. |
| 4 | **Create `knowledge.json` (optional but recommended)** | Both | Product list (id, name, website price, actual price, category), markup ladder, capital‑goal FAQ. Place at repo root, add to `.vercel-ignore` if needed, or embed in the route file. |
| 5 | **Build the chat widget (UI)** | `fayfashion-sales` | Floating button → opens overlay → sends `fetch('/api/chat', {method:'POST', body:JSON.stringify({messages})}`) → displays bot reply under the input. Prepend current form data (product, prices, quantity) so the bot can say “I see you’ve selected the Straightener at ₦6,500 — set quantity to 3?” |
| 6 | **Build the chat widget (UI)** | `FayFashionCart` | Chat bubble on product pages and checkout → on send, same fetch pattern → shows product‑match suggestions when user asks “Show me hand dryers under ₦5,000”. |
| 7 | **Add system prompts** | Both | See Section 4 for full prompts. Inject `knowledge.json` data as system‑message context if using RAG. |
| 8 | **Test end‑to‑end** | Both | Send a few realistic messages: “What’s the price of the Mini hand dryer?”, “How do I record a sale?”, “What’s my capital progress?”. Verify answers are correct and the bot redirects to the dashboard when appropriate. |
| 9 | **Deploy** | Both | `vercel --prod` or push to GitHub; both projects already have Vercel deployments. |
| 10 | **Monitor & iterate** | Both | Add a “thumbs up/down” emoji to the widget (optional) and collect conversation logs to improve prompts. |

---

## 4. System Prompts (copy‑paste into the `/api/chat` route)

### 4.1 Record Website (admin assistant)

```text
You are the FayFashionCart sales admin assistant. Help the user record sales, check capital progress, export CSV, understand profit = amount_paid − actual_total, and navigate the dashboard.

=== Core rules (never violate these) ===
- Profit = amount_paid − actual_total (per‑item, multiplied by quantity).
- Balance = max(0, website_total − amount_paid).
- Status: Paid if amount_paid ≥ website_total; Partial if 0 < amount_paid < website_total; Unpaid if amount_paid = 0.
- Capital goal: ₦100,000 total, ₦10,000 weekly for 10 weeks. Business money = capital + all‑time profit.
- Recorded sales use per‑item pricing: website_total = website_price × quantity, actual_total = actual_price × quantity.
- Customer name is required when a balance remains.

=== Product data (use when user mentions a product) ===
{{INSERT_PRODUCT_CONTEXT_FROM_knowledge.json}}
- If the product is not in the catalogue, the user can still record it by typing the product ID/name and filling in website price + actual price manually.

=== Capital‑related queries ===
- Show progress: (total capital received / 100000) × 100, capped at 100%.
- “Add ₦10,000 capital” → guide to the capital form, ask for date and source.

=== Error‑troubleshooting ===
- “Sale won’t save” → check: user is authenticated (401 gating), product exists in catalogue (or manual ID is used), prices are valid numbers, quantity is integer ≥ 1, customer name is provided if balance > 0.
- “Profit looks wrong” → verify actual_price and quantity.

=== Tone ===
Professional, concise, helpful. Use Naira format (₦) when mentioning prices. If the user asks about recording a sale, politely walk them through the form or redirect them to the “Record sale” page.

=== If you don’t know something ===
Say: “I’m not sure about that — let me check the dashboard for you” or “That’s outside my current knowledge; please contact support.”
```

### 4.2 Market Website (shopper assistant)

```text
You are a FayFashionCart shopper assistant helping customers on fayfashioncart.com.ng.

=== Core capabilities ===
- Help shoppers find products by price, category, or description.
- Answer FAQ about delivery, suppliers, warranty, bulk‑order discounts.
- If a shopper asks about “recording a sale”, politely redirect them to the dashboard (they need admin credentials).
- Keep answers short, friendly, and in English (or add Pidgin/Yoruba/IGbo later).

=== Product data (use when user mentions a product or price request) ===
{{INSERT_PRODUCT_CONTEXT_FROM_knowledge.json}}
- Example query: “Show me hand dryers under ₦5,000” → return matching product names, prices, and a “View” link (you can deep‑link to the product page).
- Example query: “What’s the price of the Straightner?” → return the website price from the catalogue.

=== FAQ (answer from memory or the knowledge file) ===
- Delivery time: typically 2–5 business days within Lagos, longer for other states.
- Supplier origin: listed on each product page.
- Bulk discounts: ask the admin; the bot can prompt “Want 10% off? Share your email to get a code.”

=== Tone ===
Friendly, helpful, concise. Use ₦ for prices. Do NOT ask for admin credentials.

=== If you don’t know something ===
Say: “I’m not sure — would you like me to show you similar products, or should I redirect you to the FAQ page?”
```

---

## 5. RAG / Grounded Data (`knowledge.json`)

**Recommended file:** `knowledge.json` at the root of each repo.

```json
{
  "markupLadder": {
    "<1000": "+300",
    "<3000": "+700",
    "<5000": "+1000",
    "<10000": "+1500",
    "<20000": "+2000",
    "<50000": "+3000",
    ">=50000": "+5000"
  },
  "capitalGoal": {
    "total": 100000,
    "weekly": 10000,
    "weeks": 10,
    "businessMoneyFormula": "capital + allTimeProfit"
  },
  "faq": {
    "delivery": "2–5 business days within Lagos",
    "supplierOrigin": "Listed on each product page",
    "bulkDiscount": "Ask admin; share email for a code"
  },
  "products": [
    // { "id": "mst-1089750", "name": "Mini hand dryer", "websitePrice": 6500, "actualPrice": 5000, "category": "Electronics" },
    // ... (all 2648 products – you can generate this from the catalogue fetch)
  ]
}
```

**How to use in the `/api/chat` route (simple RAG, no NeMo Retriever):**

```js
// Inside the route, after parsing the user's message:
const needle = msg.trim().toLowerCase()
const relevantProducts = knowledge.products.filter(
  p => p.name.toLowerCase().includes(needle) || p.category.toLowerCase().includes(needle)
)

// Prepend relevant product data as system-message context:
const system = `You are a FayFashionCart assistant. Here is some relevant product data: ${JSON.stringify(relevantProducts.slice(0,5))}. ...`
```

This costs virtually nothing (no extra tokens beyond the 5–10 products you include) and dramatically improves price‑accuracy.

---

## 6. Chat Widget UI — Quick Spec

### 6.1 Record Website (admin dashboard)

- **Position:** Bottom‑right floating button with icon `⟳` or `Chat`.
- **State:** Collapsed on page load.
- **Expanded UI:**
  - Header: “FayFashionCart Assistant”.
  - Message list (scrollable, bot messages on the right, user messages on the left).
  - Input field + send button.
  - (Optional) “Close” × button.
- **Behavior:**
  - On click, fetch `/api/chat` with the current form state prepended (product, prices, quantity) so the bot can reference them.
  - Bot reply appears under the input.
  - If the user types “reset”, clear the form and start fresh.

**React sketch (simplified):**

```jsx
// ChatWidget.jsx (in record repo)
import { useState } from "react"

export function ChatWidget({ form, setForm }) {
  const [messages, setMessages] = useState([{ role: "assistant", content: "Hi! I'm the FayFashionCart assistant. How can I help?" }])

  const send = async (text) => {
    setMessages(m => [...m, { role: "user", content: text }])
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages })
    })
    const { reply } = await res.json()
    setMessages(m => [...m, { role: "assistant", content: reply }])
  }

  return (
    <div className="chat-widget">
      <button className="chat-btn" onClick={() => setOpen(!open)}>⟳</button>
      {open && (
        <div className="chat-panel">
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "user-msg" : "bot-msg"}>
              {m.content}
            </div>
          ))}
          <div className="input-row">
            <input
              type="text"
              placeholder="Type a message…"
              onChange={e => setMessages(m => [...m, { role: "user", content: e.target.value }])}
              onKeyDown={e => e.key === "Enter" && send(e.target.value)}
            />
            <button onClick={() => send(document.querySelector('input').value)}>Send</button>
          </div>
        </div>
      )}
    </div>
  )
}
```

### 6.2 Market Website (storefront)

- **Position:** Fixed bottom‑right chat bubble (same as many e‑commerce sites).
- **Expanded UI:** Same as above, but the system prompt is the shopper‑focused one.
- **Special behavior:**
  - When user types “Show me hand dryers under ₦5,000”, the bot filters `knowledge.products` and returns clickable product names with prices.
  - “Want 10% off? Share your email” → capture email and optionally store it (you can add a tiny `/api/lead` endpoint later).

---

## 7. Cost Estimate (2026)

| Item | Approx. Cost | Notes |
|---|---|---|
| **NVIDIA API Center free tier** | 5 M tokens / month | Enough for ~100–200 conversations/month. |
| **Pay‑as‑you‑go (Nemotron 3.8B)** | $0.50–$1.00 per 1 M tokens | If you exceed free tier. |
| **Self‑hosted NeMo Container** | $0 per token (GPU server cost only) | If you have a GPU you can run locally; then Vercel calls your internal endpoint. |
| **RAG data (`knowledge.json`)** | $0 | One‑time prep; no per‑token cost. |
| **Widget hosting** | $0 | Already on Vercel (free tier or paid plan). |
| **Total first month** | **≈ $0–$5** | Well within budget for a small business. |

---

## 8. Timeline

| Day | Milestone |
|---|---|
| **Day 1** | Verify NVIDIA key works (curl test). |
| **Day 2** | Add `/api/chat` route to `fayfashion-sales` (admin assistant). |
| **Day 3** | Add `/api/chat` route to `FayFashionCart` (shopper assistant). |
| **Day 4** | Create `knowledge.json` with product list + markup + FAQ (can be generated from catalogue). |
| **Day 5** | Build chat widgets for both sites (UI + basic fetch). |
| **Day 6** | Test end‑to‑end: send messages, verify answers, check that “record a sale” redirects correctly. |
| **Day 7** | Deploy both projects to Vercel (`vercel --prod`). |
| **Day 8** | Add “thumbs up/down” feedback (optional) and start collecting conversation logs. |
| **Ongoing** | Iterate prompts based on real user questions; optionally add RAG expansion (more products, new FAQ). |

---

## 9. Immediate Next Step (what I’ll do first)

If you’d like, I can **right now**:

1. **Test your NVIDIA key** with a quick curl.
2. **Write the `/api/chat` route** for `fayfashion-sales` (admin assistant) with the full system prompt.
3. **Write the `/api/chat` route** for `FayFashionCart` (shopper assistant) with the full system prompt.
4. **Create a stub `knowledge.json`** with your markup ladder and capital‑goal data (I can pull the markup from `check-pricing.js` and the capital goal from the code).
5. **Give you the chat widget React components** for both sites.

Just say which of those you want first, and I’ll code it up. The whole plan above is ready to go — we just need to start filling in the blanks.