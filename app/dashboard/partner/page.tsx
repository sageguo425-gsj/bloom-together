import { createClient } from '@/lib/supabase/server'
import { PartnerPet } from './components/PartnerPet'
import { MessageBoard } from './components/MessageBoard'
import { PartnerInvitation } from './components/PartnerInvitation'
import { CoupleHeader } from './components/CoupleHeader'
import { CoupleHabits } from './components/CoupleHabits'
import { PartnerToday } from './components/PartnerToday'
import { SharedGoals } from './components/SharedGoals'
import { formatFocusMinutes } from '@/lib/utils'

// 禁用页面缓存
export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function PartnerPage() {
  const supabase = await createClient()

  // 获取当前用户
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return (
      <main className="mx-auto max-w-3xl px-3.5 py-10">
        <PartnerInvitation />
      </main>
    )
  }

  // 获取当前用户的 partner_id
  const { data: currentUser } = await supabase
    .from('users')
    .select('partner_id, username, email')
    .eq('id', user.id)
    .single()

  // 如果没有伴侣，显示邀请界面
  if (!currentUser?.partner_id) {
    return (
      <main className="mx-auto max-w-3xl px-3.5 py-10">
        <PartnerInvitation />
      </main>
    )
  }

  // 获取伴侣信息
  const { data: partner } = await supabase
    .from('users')
    .select('id, username, email, avatar, level, exp')
    .eq('id', currentUser.partner_id)
    .single()

  if (!partner) {
    return (
      <main className="mx-auto max-w-3xl px-3.5 py-10">
        <PartnerInvitation />
      </main>
    )
  }

  const { data: currentUserExpData } = await supabase
    .from('users')
    .select('exp, exp_spent')
    .eq('id', user.id)
    .single()

  const userTotalExp = currentUserExpData?.exp || 0
  const userSpentExp = currentUserExpData?.exp_spent || 0
  const availableExp = Math.max(userTotalExp - userSpentExp, 0)

  const [user1Id, user2Id] = [user.id, partner.id].sort()
  const coupleKey = `${user1Id}:${user2Id}`

  const { data: existingPet } = await supabase
    .from('couple_pets')
    .select('*')
    .eq('couple_key', coupleKey)
    .maybeSingle()

  let couplePet = existingPet

  if (!couplePet) {
    const { data: createdPet } = await supabase
      .from('couple_pets')
      .insert({
        couple_key: coupleKey,
        user1_id: user1Id,
        user2_id: user2Id,
        name: '阿凛',
        species: 'german_shepherd',
        hunger: 0,
      })
      .select('*')
      .single()

    if (createdPet) {
      couplePet = createdPet
    } else {
      const { data: reloadedPet } = await supabase
        .from('couple_pets')
        .select('*')
        .eq('couple_key', coupleKey)
        .maybeSingle()

      couplePet = reloadedPet
    }
  }

  // 获取伴侣当日任务（使用东八区日期，避免部署环境时区影响）
  const now = new Date()
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  const todayStart = new Date(`${today}T00:00:00.000+08:00`)
  const todayEnd = new Date(`${today}T23:59:59.999+08:00`)

  // 获取伴侣当日尚未完成的任务
  const { data: todayIncompleteTasks } = await supabase
    .from('tasks')
    .select('*')
    .eq('user_id', partner.id)
    .eq('date', today)
    .in('status', ['pending', 'in_progress'])
    .order('date', { ascending: true })
    .order('start_time', { ascending: true })
    .limit(50)

  // 获取伴侣当日完成的任务
  const { data: completedTodayTasks } = await supabase
    .from('tasks')
    .select('*')
    .eq('user_id', partner.id)
    .eq('status', 'completed')
    .not('completed_at', 'is', null)
    .gte('completed_at', todayStart.toISOString())
    .lte('completed_at', todayEnd.toISOString())
    .order('completed_at', { ascending: false })
    .limit(50)

  // 获取伴侣今日任务统计
  const { data: todayTasks } = await supabase
    .from('tasks')
    .select('id, status')
    .eq('user_id', partner.id)
    .eq('date', today)

  const todayTasksCompleted = todayTasks?.filter(t => t.status === 'completed').length || 0
  const todayTasksTotal = todayTasks?.length || 0

  // 获取伴侣今日专注时长
  const { data: pomodoroSessions } = await supabase
    .from('pomodoro_sessions')
    .select('duration')
    .eq('user_id', partner.id)
    .eq('mode', 'work')
    .eq('completed', true)
    .not('ended_at', 'is', null)
    .gte('ended_at', todayStart.toISOString())
    .lte('ended_at', todayEnd.toISOString())

  const todayFocusTime = Math.round((pomodoroSessions?.reduce((sum, s) => sum + s.duration, 0) || 0) / 60)

  // 获取伴侣习惯统计
  const { data: allHabits } = await supabase
    .from('habits')
    .select('id')
    .eq('user_id', partner.id)
    .eq('is_active', true)

  const { data: todayCheckins } = await supabase
    .from('habit_checkins')
    .select('habit_id')
    .eq('user_id', partner.id)
    .gte('created_at', `${today}T00:00:00`)
    .lte('created_at', `${today}T23:59:59`)

  const habitsChecked = todayCheckins?.length || 0
  const habitsTotal = allHabits?.length || 0

  // 获取伴侣活跃项目数（已完成项目不计入）
  const { data: activeProjects } = await supabase
    .from('projects')
    .select('id')
    .eq('user_id', partner.id)
    .in('status', ['active', 'pending', 'in_progress'])


  // 获取伴侣未完成的项目。伴侣空间沿用既有读取权限，不依赖 is_shared 标记。
  const { data: projects } = await supabase
    .from('projects')
    .select('*')
    .eq('user_id', partner.id)
    .neq('status', 'completed')
    .order('created_at', { ascending: false })

  const projectTitleById = new Map(
    (projects || []).map((project) => [project.id, project.title])
  )

  const addProjectTitleToTasks = (tasks: typeof todayIncompleteTasks) => (
    (tasks || []).map((task) => ({
      ...task,
      project_title: task.project_id ? projectTitleById.get(task.project_id) || null : null,
    }))
  )

  const todayIncompleteTasksWithProjectTitles = addProjectTitleToTasks(todayIncompleteTasks)
  const completedTodayTasksWithProjectTitles = addProjectTitleToTasks(completedTodayTasks)

  const myName = currentUser?.username || currentUser?.email || '我'
  const partnerName = partner.username || partner.email || '♥'
  const secTitle = (t: string) => (
    <div className="mt-5 border-l-4 border-[#2e5e34] pl-2 text-[15px] font-extrabold text-[#2e5e34]">{t}</div>
  )
  const statCard = (value: string, label: string) => (
    <div className="rounded-2xl border border-[#78aa78]/30 bg-white/95 px-1 py-2.5 shadow-[6px_8px_16px_rgba(46,94,52,0.14)]">
      <div className="text-lg font-extrabold text-[#2e5e34]">{value}</div>
      <div className="text-[11px] text-[#7a9a7d]">{label}</div>
    </div>
  )

  return (
    <main className="mx-auto max-w-3xl px-3.5 pb-24 pt-5">
      <CoupleHeader coupleKey={coupleKey} myName={myName} partnerName={partnerName} />

      <div className="mt-3 grid grid-cols-4 gap-2 text-center">
        {statCard(`${todayTasksCompleted}/${todayTasksTotal}`, '今日任务')}
        {statCard(formatFocusMinutes(todayFocusTime), '专注时长')}
        {statCard(`${habitsChecked}个`, '习惯打卡')}
        {statCard(`${activeProjects?.length || 0}个`, '活跃项目')}
      </div>

      {secTitle('一起打卡')}
      <CoupleHabits coupleKey={coupleKey} myId={user.id} partnerId={partner.id} myName={myName} partnerName={partnerName} />

      {secTitle('对方今天')}
      <PartnerToday incomplete={todayIncompleteTasksWithProjectTitles} completed={completedTodayTasksWithProjectTitles} />

      {secTitle('留言')}
      <div className="mt-3 rounded-2xl border border-[#78aa78]/30 bg-white/95 shadow-[6px_8px_16px_rgba(46,94,52,0.14)]">
        <MessageBoard />
      </div>

      {secTitle('共同目标')}
      <div className="mt-3">
        <SharedGoals coupleKey={coupleKey} />
      </div>

      {secTitle('我们的宠物')}
      <div className="mt-3">
        <PartnerPet
          initialPet={couplePet || null}
          initialAvailableExp={availableExp}
          coupleKey={coupleKey}
          currentUserId={user.id}
          partnerId={partner.id}
        />
      </div>
    </main>
  )
}
