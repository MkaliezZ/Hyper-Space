'use client'

import Link from 'next/link'
import { DndContext, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core'
import { useState, useTransition, type ReactNode } from 'react'
import { moveTask } from '@/app/(site)/studio/actions'

const lanes = { todo: '待办', doing: '进行中', done: '完成' } as const
type Status = keyof typeof lanes
export type BoardTask = { id: number; title: string; status: Status; dueDate?: string | null; assignee?: string; movable: boolean }

function Task({ task, disabled, change }: { task: BoardTask; disabled: boolean; change: (id: number, status: Status) => void }) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({ id: task.id, disabled: disabled || !task.movable })
  return <article ref={setNodeRef} className="task" style={transform ? { transform: 'translate3d(' + transform.x + 'px,' + transform.y + 'px,0)', zIndex: 1 } : undefined}>
    <div className="task-head"><Link href={'/admin/collections/tasks/' + task.id}>{task.title}</Link>
      {task.movable && <button type="button" className="handle" disabled={disabled} aria-label={'拖动' + task.title} {...listeners} {...attributes}>⠿</button>}
    </div>
    {(task.assignee || task.dueDate) && <small>{[task.assignee, task.dueDate?.slice(0, 10)].filter(Boolean).join(' · ')}</small>}
    {task.movable && <select aria-label={task.title + '的状态'} value={task.status} disabled={disabled} onChange={(event) => change(task.id, event.target.value as Status)}>
      {Object.entries(lanes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>}
  </article>
}

function Lane({ status, children }: { status: Status; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  return <section className={isOver ? 'lane lane-hover' : 'lane'} ref={setNodeRef}><h3>{lanes[status]}</h3>{children}</section>
}

export function TaskBoard({ tasks }: { tasks: BoardTask[] }) {
  const [pending, start] = useTransition()
  const [message, setMessage] = useState('')
  function change(id: number, status: Status) {
    if (tasks.find((task) => task.id === id)?.status === status) return
    start(async () => {
      const result = await moveTask(id, status)
      setMessage(result.error ?? result.message ?? '')
    })
  }
  function dropped({ active, over }: DragEndEvent) {
    if (typeof active.id === 'number' && over && typeof over.id === 'string' && Object.hasOwn(lanes, over.id)) {
      change(active.id, over.id as Status)
    }
  }
  return <DndContext id="space-task-board" onDragEnd={dropped}>
    <div className="lanes">{(Object.keys(lanes) as Status[]).map((status) => <Lane key={status} status={status}>
      {tasks.filter((task) => task.status === status).map((task) => <Task key={task.id} task={task} change={change} disabled={pending} />)}
    </Lane>)}</div>
    {message && <p role="status">{message}</p>}
  </DndContext>
}
