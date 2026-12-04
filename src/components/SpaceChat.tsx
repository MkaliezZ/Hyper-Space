'use client'

import { LiveKitRoom, RoomAudioRenderer, StartAudio, useLocalParticipant, useParticipants } from '@livekit/components-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ChatMessage } from '@/lib/chat'

type Call = { url: string; token: string }

function CallControls({ leave }: { leave: () => void }) {
  const { isMicrophoneEnabled, localParticipant } = useLocalParticipant()
  const people = useParticipants()
  return <div className="tools call-controls">
    <span>通话中 · {people.length} 人</span>
    <button type="button" onClick={() => { void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled).catch(leave) }}>
      {isMicrophoneEnabled ? '静音' : '开启麦克风'}
    </button>
    <StartAudio label="播放通话音频" />
    <button type="button" onClick={leave}>退出通话</button>
  </div>
}

export function SpaceChat({ location }: { location: number }) {
  const base = '/api/chat/' + location
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [history, setHistory] = useState<ChatMessage[]>([])
  const [text, setText] = useState('')
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState<Blob | null>(null)
  const [recording, setRecording] = useState(false)
  const [sending, setSending] = useState(false)
  const [granted, setGranted] = useState(true)
  const [canLoadMore, setCanLoadMore] = useState(true)
  const [call, setCall] = useState<Call | null>(null)
  const [joining, setJoining] = useState(false)
  const [recordingRequest, setRecordingRequest] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const live = useRef(true)

  useEffect(() => {
    live.current = true
    const events = new EventSource(base + '/stream')
    const read = (event: MessageEvent<string>) => setMessages(JSON.parse(event.data) as ChatMessage[])
    const denied = () => {
      events.close()
      setGranted(false)
      setMessages([])
      setHistory([])
      setCall(null)
      setNotice('当前账号已失去频道访问权限。')
    }
    events.addEventListener('messages', read)
    events.addEventListener('denied', denied)
    events.onopen = () => setNotice('')
    events.onerror = () => {
      if (events.readyState === EventSource.CLOSED) denied()
      else setNotice('频道正在重新连接。')
    }
    return () => {
      live.current = false
      if (recorder.current?.state === 'recording') recorder.current.stop()
      events.close()
    }
  }, [base])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if ((!text.trim() && !draft) || sending || !granted) return
    setSending(true)
    setNotice('')
    try {
      const form = new FormData()
      form.append('requestId', crypto.randomUUID())
      if (draft) form.append('voice', draft, 'voice')
      else form.append('text', text.trim())
      const response = await fetch(base, { method: 'POST', body: form })
      const result = await response.json() as { error?: string; message?: ChatMessage }
      if (!response.ok || !result.message) throw new Error(result.error ?? '发送失败。')
      setText('')
      setDraft(null)
      const sent = result.message
      setMessages((current) => current.some((message) => message.id === sent.id) ? current : [...current, sent])
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '发送失败。')
    } finally {
      setSending(false)
    }
  }

  async function startRecording() {
    if (recordingRequest || recording || !granted) return
    setRecordingRequest(true)
    setNotice('')
    let microphone: MediaStream | undefined
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('当前浏览器不能录音。请在 HTTPS 或本机访问。')
      const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type))
      if (!mimeType) throw new Error('浏览器没有可用的录音格式。')
      microphone = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!live.current) {
        microphone.getTracks().forEach((track) => track.stop())
        return
      }
      const stream = microphone
      const input = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
      const chunks: BlobPart[] = []
      const timer = window.setTimeout(() => { if (input.state === 'recording') input.stop() }, 60_000)
      input.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      input.onstop = () => {
        window.clearTimeout(timer)
        stream.getTracks().forEach((track) => track.stop())
        if (!live.current) return
        setRecording(false)
        const audio = new Blob(chunks, { type: input.mimeType })
        if (audio.size > 0) setDraft(audio)
        else setNotice('未录到可发送的音频。')
      }
      input.start()
      recorder.current = input
      setRecording(true)
    } catch (error) {
      microphone?.getTracks().forEach((track) => track.stop())
      setNotice(error instanceof Error ? error.message : '无法访问麦克风。')
    } finally {
      setRecordingRequest(false)
    }
  }

  async function join() {
    setJoining(true)
    setNotice('')
    try {
      const response = await fetch(base + '/call', { method: 'POST' })
      const result = await response.json() as Call & { error?: string }
      if (!response.ok) throw new Error(result.error ?? '无法加入语音通话。')
      if (live.current) setCall({ url: result.url, token: result.token })
    } catch (error) { setNotice(error instanceof Error ? error.message : '无法加入语音通话。') }
    finally { setJoining(false) }
  }

  const merged = Array.from(new Map([...history, ...messages].map((message) => [message.id, message])).values()).sort((a, b) => a.id - b.id)
  async function older() {
    const first = merged[0]
    if (!first) return
    try {
      const response = await fetch(base + '?before=' + first.id)
      const result = await response.json() as { messages?: ChatMessage[]; error?: string }
      if (!response.ok || !result.messages) throw new Error(result.error ?? '无法读取历史。')
      setHistory((current) => [...result.messages!, ...current])
      setCanLoadMore(result.messages.length === 50)
    } catch (error) { setNotice(error instanceof Error ? error.message : '无法读取历史。') }
  }

  return <div className="chat">
    <div className="tools">
      {!call && <button type="button" onClick={join} disabled={joining || !granted}>加入语音通话</button>}
      {merged.length >= 50 && canLoadMore && <button type="button" onClick={older}>加载更早的消息</button>}
    </div>
    {call && <LiveKitRoom serverUrl={call.url} token={call.token} audio={true} video={false} connect={true}
      onDisconnected={() => setCall(null)} onError={(error) => { setNotice(error.message); setCall(null) }}>
      <RoomAudioRenderer />
      <CallControls leave={() => setCall(null)} />
    </LiveKitRoom>}
    <ol className="messages" aria-label="员工频道消息" aria-live="polite">
      {merged.map((message) => <li key={message.id} className={message.mine ? 'message mine' : 'message'}>
        <small>{message.senderName} · {new Date(message.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</small>
        {message.kind === 'voice' ? <audio controls preload="none" src={'/api/chat/audio/' + message.id} aria-label={message.senderName + '的语音留言'} /> : <p>{message.text}</p>}
      </li>)}
    </ol>
    {granted && <form className="composer" onSubmit={submit}>
      {draft ? <p>语音已就绪</p> : <textarea aria-label="输入消息" value={text} onChange={(event) => setText(event.target.value)} rows={2} maxLength={2000} placeholder="输入消息" />}
      <div className="tools">
        <button className="button" type="submit" disabled={sending || recording || (!text.trim() && !draft)}>发送</button>
        {recording ? <button type="button" onClick={() => recorder.current?.stop()}>结束录音</button>
          : draft ? <button type="button" onClick={() => setDraft(null)}>移除语音</button>
          : <button type="button" onClick={startRecording} disabled={recordingRequest || sending}>录制语音</button>}
      </div>
    </form>}
    {notice && <p role="status">{notice}</p>}
  </div>
}

export function ChatPanel({ location }: { location: number }) {
  const [open, setOpen] = useState(false)
  return <section>
    <div className="section-heading"><h2>员工频道</h2>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '收起频道' : '打开频道'}</button></div>
    {open && <SpaceChat location={location} />}
  </section>
}
