import { redirect } from 'next/navigation'

// 番茄钟页面已下线，旧链接直接回主页（专注数据表保留不动）
export default function PomodoroPage() {
  redirect('/dashboard')
}
