import { createClient } from '@/lib/supabase/server'
import { PartnerPet } from './components/PartnerPet'
import { MessageBoard } from './components/MessageBoard'
import { PartnerInvitation } from './components/PartnerInvitation'
import { CoupleHeader } from './components/CoupleHeader'
import { CoupleHabits } from './components/CoupleHabits'
import { PartnerToday } from './components/PartnerToday'
import { SharedGoals } from './components/SharedGoals'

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
    .select('partner_id, username, email, avatar')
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

  const [user1Id, user2Id] = [user.id, partner.id].sort()
  const coupleKey = `${user1Id}:${user2Id}`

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

  // 以下查询互不依赖，全部并行（原来串行 9 趟往返）
  const [
    { data: currentUserExpData },
    { data: existingPet },
    { data: todayIncompleteTasks },
    { data: completedTodayTasks },
    { data: todayTasks },
    { data: allHabits },
    { data: todayCheckins },
    { data: activeProjects },
    { data: projects },
  ] = await Promise.all([
    supabase.from('users').select('exp, exp_spent').eq('id', user.id).single(),
    supabase.from('couple_pets').select('*').eq('couple_key', coupleKey).maybeSingle(),
    supabase
      .from('tasks')
      .select('*')
      .eq('user_id', partner.id)
      .eq('date', today)
      .in('status', ['pending', 'in_progress'])
      .order('date', { ascending: true })
      .order('start_time', { ascending: true })
      .limit(50),
    supabase
      .from('tasks')
      .select('*')
      .eq('user_id', partner.id)
      .eq('status', 'completed')
      .not('completed_at', 'is', null)
      .gte('completed_at', todayStart.toISOString())
      .lte('completed_at', todayEnd.toISOString())
      .order('completed_at', { ascending: false })
      .limit(50),
    supabase.from('tasks').select('id, status').eq('user_id', partner.id).eq('date', today),
    supabase.from('habits').select('id').eq('user_id', partner.id).eq('is_active', true),
    supabase
      .from('habit_checkins')
      .select('habit_id')
      .eq('user_id', partner.id)
      .gte('created_at', `${today}T00:00:00`)
      .lte('created_at', `${today}T23:59:59`),
    supabase
      .from('projects')
      .select('id')
      .eq('user_id', partner.id)
      .in('status', ['active', 'pending', 'in_progress']),
    // 伴侣未完成的项目。伴侣空间沿用既有读取权限，不依赖 is_shared 标记。
    supabase
      .from('projects')
      .select('*')
      .eq('user_id', partner.id)
      .neq('status', 'completed')
      .order('created_at', { ascending: false }),
  ])

  const userTotalExp = currentUserExpData?.exp || 0
  const userSpentExp = currentUserExpData?.exp_spent || 0
  const availableExp = Math.max(userTotalExp - userSpentExp, 0)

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

  const todayTasksCompleted = todayTasks?.filter(t => t.status === 'completed').length || 0
  const todayTasksTotal = todayTasks?.length || 0
  const habitsChecked = todayCheckins?.length || 0
  const habitsTotal = allHabits?.length || 0
  void habitsTotal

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
  const secTitle = (t: string, en: string) => (
    <div className="mt-5 border-l-4 border-[#2e5e34] pl-2 text-[15px] font-extrabold text-[#2e5e34] lg:mb-4 lg:mt-0 lg:border-none lg:pl-0 lg:text-xs lg:font-bold lg:tracking-[0.22em] lg:text-[#8aa583]">
      <span className="lg:hidden">{t}</span>
      <span className="hidden lg:inline">{en}</span>
    </div>
  )
  const deskCard = 'lg:rounded-[28px] lg:border lg:border-white/90 lg:bg-white/85 lg:px-[34px] lg:py-[30px] lg:shadow-[0_18px_40px_rgba(90,120,80,.12)]' 
  const statCard = (value: string, label: string) => (
    <div className="rounded-2xl border border-[#78aa78]/30 bg-white/95 px-1 py-2.5 shadow-[6px_8px_16px_rgba(46,94,52,0.14)]">
      <div className="text-lg font-extrabold text-[#2e5e34]">{value}</div>
      <div className="text-[11px] text-[#7a9a7d]">{label}</div>
    </div>
  )

  return (
    <main className="mx-auto max-w-3xl px-3.5 pb-24 pt-5 lg:max-w-[1240px] lg:px-8 lg:pb-16 lg:pt-8">
      <div className="lg:rounded-[32px] lg:bg-[linear-gradient(160deg,#f3f8ec_0%,#fdf3f0_55%,#f6faf1_100%)] lg:p-7">
      <div className="lg:grid lg:grid-cols-2 lg:gap-4 lg:[grid-template-areas:'header_header'_'pet_stats'_'pet_habits'_'pet_goals'_'messages_today']">
      <div className="lg:[grid-area:header]">
        <CoupleHeader coupleKey={coupleKey} myName={myName} partnerName={partnerName} myAvatar={currentUser?.avatar} partnerAvatar={partner.avatar} />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-center lg:hidden">
        {statCard(`${todayTasksCompleted}/${todayTasksTotal}`, '今日任务')}
        {statCard(`${habitsChecked}个`, '习惯打卡')}
        {statCard(`${activeProjects?.length || 0}个`, '活跃项目')}
      </div>

      <section className="hidden lg:block lg:[grid-area:stats]">
        <div className="grid grid-cols-3 text-center lg:rounded-[28px] lg:border lg:border-white/90 lg:bg-white/85 lg:px-[34px] lg:py-3.5 lg:shadow-[0_18px_40px_rgba(90,120,80,.12)]">
          <div><div className="text-[20px] font-extrabold leading-tight text-[#2e5e34]">{todayTasksCompleted}/{todayTasksTotal}</div><div className="text-[11px] text-[#8aa583]">今日任务</div></div>
          <div><div className="text-[20px] font-extrabold leading-tight text-[#2e5e34]">{habitsChecked}个</div><div className="text-[11px] text-[#8aa583]">习惯打卡</div></div>
          <div><div className="text-[20px] font-extrabold leading-tight text-[#2e5e34]">{activeProjects?.length || 0}个</div><div className="text-[11px] text-[#8aa583]">活跃项目</div></div>
        </div>
      </section>

      <section className="lg:[grid-area:habits]">
        {secTitle('一起打卡', 'TOGETHER · 一起打卡')}
        <CoupleHabits coupleKey={coupleKey} myId={user.id} partnerId={partner.id} myName={myName} partnerName={partnerName} myAvatar={currentUser?.avatar} partnerAvatar={partner.avatar} />
      </section>

      <section className="lg:[grid-area:today]">
        {secTitle('对方今天', 'HER DAY · 她今天')}
        <PartnerToday incomplete={todayIncompleteTasksWithProjectTitles} completed={completedTodayTasksWithProjectTitles} />
      </section>

      <section className="lg:[grid-area:messages]">
        {secTitle('留言', 'MESSAGES · 留言板')}
        <div className={`mt-3 rounded-2xl border border-[#78aa78]/30 bg-white/95 shadow-[6px_8px_16px_rgba(46,94,52,0.14)] lg:mt-0 ${deskCard}`}>
          <MessageBoard />
        </div>
      </section>

      <section className="lg:[grid-area:goals]">
        {secTitle('共同目标', 'GOALS · 共同目标')}
        <div className={`mt-3 lg:mt-0 ${deskCard}`}>
          <SharedGoals coupleKey={coupleKey} />
        </div>
      </section>

      <section className="lg:[grid-area:pet]">
        <div className="mt-5 border-l-4 border-[#2e5e34] pl-2 text-[15px] font-extrabold text-[#2e5e34] lg:hidden">我们的宠物</div>
        <div className="mt-3 lg:mt-0 lg:h-full">
          <PartnerPet
            initialPet={couplePet || null}
            initialAvailableExp={availableExp}
            coupleKey={coupleKey}
            currentUserId={user.id}
            partnerId={partner.id}
          />
        </div>
      </section>
      </div>
      </div>
    </main>
  )
}
