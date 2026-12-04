import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './space.css'

export const metadata: Metadata = { title: 'Hyper Space', description: '商业场所的任务、人员和内容展示' }

export default function SiteLayout({ children }: { children: ReactNode }) {
  return <html lang="zh-CN"><body>{children}</body></html>
}
