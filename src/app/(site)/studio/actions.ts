'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { APIError } from 'payload'
import { relationId } from '@/lib/access'
import { spacePayload } from '@/lib/payload'
import { actorRequest, changeRelease, type ReleaseCommand } from '@/lib/publication'

export type ActionState = { error?: string; message?: string }

export async function publishDisplay(_: ActionState, form: FormData): Promise<ActionState> {
  const location = relationId(form.get('location'))
  const expectedRevision = Number(form.get('revision'))
  const action = form.get('action')
  if (!location || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return { error: '发布参数无效。' }
  let command: ReleaseCommand
  if (action === 'publish') {
    const fingerprint = form.get('fingerprint')
    if (typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint)) return { error: '请先预览。' }
    command = { action, expectedRevision, fingerprint }
  } else if (action === 'restore') {
    const targetRevision = relationId(form.get('target'))
    if (!targetRevision) return { error: '请选择要恢复的版本。' }
    command = { action, expectedRevision, targetRevision }
  } else if (action === 'withdraw') {
    command = { action, expectedRevision }
  } else {
    return { error: '发布动作无效。' }
  }
  try {
    const req = await actorRequest(await spacePayload(), await headers())
    const result = await changeRelease(req, location, command)
    revalidatePath('/studio')
    return { message: result.active ? '已发布版本 ' + result.revision : '已撤回公开内容。' }
  } catch (error) {
    if (error instanceof APIError) return { error: error.message }
    throw error
  }
}

export async function moveTask(id: number, status: string): Promise<ActionState> {
  if (!relationId(id) || !['todo', 'doing', 'done'].includes(status)) return { error: '任务状态无效。' }
  try {
    const req = await actorRequest(await spacePayload(), await headers())
    await req.payload.update({
      collection: 'tasks', id, req, overrideAccess: false, user: req.user, data: { status: status as 'todo' | 'doing' | 'done' },
    })
    revalidatePath('/studio')
    return { message: '任务已更新。' }
  } catch (error) {
    if (error instanceof APIError) return { error: error.status === 404 ? '任务不可访问或无权修改。' : error.message }
    throw error
  }
}
