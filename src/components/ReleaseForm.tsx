'use client'

import { useActionState } from 'react'
import { publishDisplay } from '@/app/(site)/studio/actions'

type Props = { location: number; current: number; active: boolean; previous: number | null; fingerprint: string }

export function ReleaseForm({ location, current, active, previous, fingerprint }: Props) {
  const [state, action, pending] = useActionState(publishDisplay, {})
  return <form action={action}>
    <input type="hidden" name="location" value={location} />
    <input type="hidden" name="revision" value={current} />
    <input type="hidden" name="fingerprint" value={fingerprint} />
    {previous && <input type="hidden" name="target" value={previous} />}
    <div className="tools">
      <button className="button" name="action" value="publish" disabled={pending}>发布草稿</button>
      {active && <button name="action" value="withdraw" disabled={pending}>撤回公开内容</button>}
      {previous && <button name="action" value="restore" disabled={pending}>恢复版本 {previous}</button>}
    </div>
    {state.error && <p role="alert">{state.error}</p>}
    {state.message && <p role="status">{state.message}</p>}
  </form>
}
