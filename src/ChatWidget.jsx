import { useState, useRef, useEffect } from 'react'

function formatPrice(n) {
  return '₦' + Number(n || 0).toLocaleString()
}

function renderInline(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
    return <span key={i}>{part}</span>
  })
}

function MessageContent({ content }) {
  const lines = String(content || '').split('\n')
  const blocks = []
  let list = []
  const flushList = () => {
    if (!list.length) return
    blocks.push(<ul className="chat-list" key={`l-${blocks.length}`}>{list.map((item,i)=><li key={i}>{renderInline(item)}</li>)}</ul>)
    list = []
  }
  for (const raw of lines) {
    const line = raw.trimEnd()
    const bullet = line.match(/^\s*[-*]\s+(.*)/)
    if (bullet) { list.push(bullet[1]); continue }
    flushList()
    if (!line.trim()) blocks.push(<div className="chat-spacer" key={`s-${blocks.length}`} />)
    else blocks.push(<p className="chat-line" key={`p-${blocks.length}`}>{renderInline(line)}</p>)
  }
  flushList()
  return <div className="chat-content">{blocks}</div>
}

function ProductCard({ product }) {
  const [imageError, setImageError] = useState(false)
  return (
    <div className="chat-product-card" title={product.name}>
      <div className="chat-product-img">
        {product.image && !imageError ? (
          <img src={product.image} alt="" loading="lazy" onError={() => setImageError(true)} />
        ) : (
          <span className="chat-product-noimg">No photo</span>
        )}
      </div>
      <span className="chat-product-name">{product.name}</span>
      <span className="chat-product-price">{formatPrice(product.price)}</span>
      {product.actualPrice != null && (
        <span className="chat-product-cost">cost {formatPrice(product.actualPrice)}</span>
      )}
      <span className="chat-product-id">{product.id}</span>
    </div>
  )
}

function Icon({ name, size = 18 }) {
  const icons = {
    chat: `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
    x: `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 6 6 6"/><path d="m6 6 6 6"/></svg>`,
    send: `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`,
    lock: `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  }
  const svg = icons[name] || icons.lock
  return <div dangerouslySetInnerHTML={{ __html: svg }} style={{ width: size, height: size }} aria-hidden="true" />
}

export function ChatWidget({ user, onRecorded }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([
    { role: 'assistant', content: "Hi! I'm your FayFashionCart sales assistant. I can see your live sales and capital records — ask who owes you, total profit, or say 'record sale | product: ... | customer: ... | paid: ...' to add a record." },
  ])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const panelRef = useRef(null)

  useEffect(() => {
    if (open && panelRef.current) {
      panelRef.current.scrollTop = panelRef.current.scrollHeight
    }
  }, [open, messages])

  const send = async (e) => {
    e.preventDefault()
    if (!input.trim() || sending) return
    const userMsg = input.trim()
    const nextMessages = [...messages, { role: 'user', content: userMsg }]
    setMessages(nextMessages)
    setInput('')
    setSending(true)

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages.slice(-12).map(({ role, content }) => ({ role, content })),
        }),
      })
      let data = {}
      try {
        data = await res.json()
      } catch {
        // Ignore non-JSON error bodies
      }
      const reply = res.ok
        ? data.reply || 'I could not generate a reply.'
        : data.error || 'The chat service is unavailable. Please try again later.'
      setMessages((m) => [
        ...m,
        { role: 'assistant', content: reply, products: Array.isArray(data.products) ? data.products : [] },
      ])
      if (res.ok && data.action && onRecorded) onRecorded(data.action)
    } catch (err) {
      setMessages((m) => [
        ...m,
        { role: 'assistant', content: 'Sorry, I could not reach the chat service. Please try again later.' },
      ])
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="chat-widget" role="region" aria-label="FayFashionCart assistant">
      <button
        className="chat-btn"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? 'Close assistant' : 'Open assistant'}
      >
        <Icon name="chat" size={20} />
      </button>

      {open && (
        <div className="chat-panel" ref={panelRef}>
          <div className="chat-header">
            <Icon name="chat" size={18} />
            <span>FayFashionCart Assistant</span>
            <button className="chat-close" onClick={() => setOpen(false)} aria-label="Close">
              <Icon name="x" size={16} />
            </button>
          </div>

          <div className="chat-messages">
            {messages.map((m, i) => (
              <div key={i} className={`chat-message ${m.role}`}>
                <div className="chat-bubble">{m.role === 'assistant' ? <MessageContent content={m.content} /> : m.content}</div>
                {m.products?.length > 0 && (
                  <div className="chat-products">
                    {m.products.map((p) => (
                      <ProductCard key={p.id} product={p} />
                    ))}
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="chat-message assistant">
                <span className="chat-bubble chat-typing">Typing…</span>
              </div>
            )}
          </div>

          <form className="chat-input-form" onSubmit={send}>
            <input
              className="chat-input"
              type="text"
              value={input}
              placeholder="Type your question…"
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
            />
            <button type="submit" className="chat-send" disabled={sending}>
              <Icon name="send" size={16} />
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
