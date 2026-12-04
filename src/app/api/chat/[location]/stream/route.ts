import { APIError } from 'payload'
import { chatError, chatLocation, recentMessages } from '@/lib/chat'
import { spacePayload } from '@/lib/payload'
import { actorRequest } from '@/lib/publication'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ location: string }> }) {
  try {
    const location = chatLocation((await params).location)
    const payload = await spacePayload()
    const actor = await actorRequest(payload, request.headers)
    let messages = await recentMessages(actor, location)
    const encoder = new TextEncoder()
    let cancelled = false
    const stream = new ReadableStream({
      async start(controller) {
        let last = ''
        try {
          for (let tick = 0; tick < 25 && !cancelled && !request.signal.aborted; tick++) {
            const event = JSON.stringify(messages)
            if (event !== last) {
              controller.enqueue(encoder.encode('event: messages\ndata: ' + event + '\n\n'))
              last = event
            } else if (tick % 10 === 0) controller.enqueue(encoder.encode(': alive\n\n'))
            await new Promise((resolve) => setTimeout(resolve, 1000))
            if (cancelled || request.signal.aborted) break
            const current = await actorRequest(payload, request.headers)
            messages = await recentMessages(current, location)
          }
        } catch (error) {
          if (!cancelled && !request.signal.aborted && error instanceof APIError && [401, 403, 404].includes(error.status)) {
            controller.enqueue(encoder.encode('event: denied\ndata: {}\n\n'))
          } else if (!cancelled && !request.signal.aborted) console.error(error)
        } finally {
          if (!cancelled) controller.close()
        }
      },
      cancel() { cancelled = true },
    })
    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' },
    })
  } catch (error) { return chatError(error) }
}
