import { createClient } from '@/lib/supabase/client'

export interface CouplePet {
  id: string
  couple_key: string
  user1_id: string
  user2_id: string
  name: string
  species: string
  growth: number
  /** 饱腹感：越高越饱 */
  hunger: number
  happiness: number
  cleanliness: number
  last_fed_at?: string | null
  created_at: string
  updated_at: string
}

export interface PetStats {
  hunger: number
  happiness: number
  cleanliness: number
}

/** 状态衰减速率（每小时），前端按 pet.updated_at 计算显示，不写库 */
export const PET_DECAY_PER_HOUR: PetStats = {
  hunger: 3,
  happiness: 1.5,
  cleanliness: 1,
}

const clampStat = (value: number) => Math.min(Math.max(value, 0), 100)

/** 以 pet.updated_at 为基准计算衰减后的当前状态 */
export function getDecayedStats(pet: CouplePet, now: Date = new Date()): PetStats {
  const updatedAt = new Date(pet.updated_at).getTime()
  const hours = Number.isFinite(updatedAt)
    ? Math.max((now.getTime() - updatedAt) / 3_600_000, 0)
    : 0
  return {
    hunger: clampStat(pet.hunger - PET_DECAY_PER_HOUR.hunger * hours),
    happiness: clampStat(pet.happiness - PET_DECAY_PER_HOUR.happiness * hours),
    cleanliness: clampStat(pet.cleanliness - PET_DECAY_PER_HOUR.cleanliness * hours),
  }
}

// ---------- 四种互动 ----------

export type PetActionType = 'feed' | 'play' | 'bath' | 'pet'

export interface PetAction {
  type: PetActionType
  name: string
  icon: string
  /** 每人每天限次 */
  dailyLimit: number
  growthGain: number
  deltas: PetStats
  message: string
}

export const PET_ACTIONS: PetAction[] = [
  {
    type: 'feed',
    name: '喂食',
    icon: '🍚',
    dailyLimit: 2,
    growthGain: 6,
    deltas: { hunger: 35, happiness: 5, cleanliness: 0 },
    message: '吃得香喷喷，尾巴摇个不停',
  },
  {
    type: 'play',
    name: '玩耍',
    icon: '🎾',
    dailyLimit: 2,
    growthGain: 6,
    deltas: { hunger: -5, happiness: 30, cleanliness: 0 },
    message: '追着球跑了一圈，超开心',
  },
  {
    type: 'bath',
    name: '洗澡',
    icon: '🛁',
    dailyLimit: 1,
    growthGain: 4,
    deltas: { hunger: 0, happiness: 5, cleanliness: 40 },
    message: '洗得干干净净，毛都蓬起来了',
  },
  {
    type: 'pet',
    name: '摸摸',
    icon: '🤲',
    dailyLimit: 3,
    growthGain: 1,
    deltas: { hunger: 0, happiness: 8, cleanliness: 0 },
    message: '眯起眼睛蹭了蹭你的手',
  },
]

export interface PetInteraction {
  id: string
  couple_key: string
  user_id: string
  action: PetActionType
  created_at: string
}

/** 今日 0 点（本地时区）ISO，供 pet_interactions 今日查询 */
export function getTodayStartISO(now: Date = new Date()) {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  return start.toISOString()
}

export async function fetchTodayInteractions(
  coupleKey: string
): Promise<PetInteraction[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('pet_interactions')
    .select('*')
    .eq('couple_key', coupleKey)
    .gte('created_at', getTodayStartISO())
    .order('created_at', { ascending: true })

  if (error) return []
  return (data ?? []) as PetInteraction[]
}

/** 某用户今日各互动次数 */
export function countTodayActions(
  interactions: PetInteraction[],
  userId: string
): Record<PetActionType, number> {
  const counts: Record<PetActionType, number> = { feed: 0, play: 0, bath: 0, pet: 0 }
  for (const item of interactions) {
    if (item.user_id === userId && item.action in counts) {
      counts[item.action] += 1
    }
  }
  return counts
}

export interface PetActionResult {
  success: boolean
  message: string
  pet?: CouplePet
  interaction?: PetInteraction
  leveledUp?: boolean
  newStageLabel?: string
}

/**
 * 执行一次互动：查今日限次 → 衰减后状态加增量写回 couple_pets → 记 pet_interactions。
 * 成长只靠日常照顾，不再消耗 EXP。
 */
export async function performPetAction(params: {
  pet: CouplePet
  coupleKey: string
  userId: string
  action: PetActionType
}): Promise<PetActionResult> {
  const { pet, coupleKey, userId, action } = params
  const config = PET_ACTIONS.find((item) => item.type === action)
  if (!config) return { success: false, message: '未知互动' }

  const supabase = createClient()

  const { count, error: countError } = await supabase
    .from('pet_interactions')
    .select('id', { count: 'exact', head: true })
    .eq('couple_key', coupleKey)
    .eq('user_id', userId)
    .eq('action', action)
    .gte('created_at', getTodayStartISO())

  if (countError) {
    return { success: false, message: `互动记录读取失败：${countError.message}` }
  }
  if ((count ?? 0) >= config.dailyLimit) {
    return { success: false, message: `今天${config.name}次数用完啦，明天再来` }
  }

  const now = new Date()
  const decayed = getDecayedStats(pet, now)
  const nextStats: PetStats = {
    hunger: Math.round(clampStat(decayed.hunger + config.deltas.hunger)),
    happiness: Math.round(clampStat(decayed.happiness + config.deltas.happiness)),
    cleanliness: Math.round(clampStat(decayed.cleanliness + config.deltas.cleanliness)),
  }
  const nextGrowth = pet.growth + config.growthGain
  const stageBefore = getPetStage(pet.growth)
  const stageAfter = getPetStage(nextGrowth)

  const { data: updatedPet, error: updateError } = await supabase
    .from('couple_pets')
    .update({
      hunger: nextStats.hunger,
      happiness: nextStats.happiness,
      cleanliness: nextStats.cleanliness,
      growth: nextGrowth,
      ...(action === 'feed' ? { last_fed_at: now.toISOString() } : {}),
    })
    .eq('id', pet.id)
    .select('*')
    .single()

  if (updateError || !updatedPet) {
    return {
      success: false,
      message: `互动失败：${updateError?.message || '请稍后再试'}`,
    }
  }

  const { data: interaction, error: insertError } = await supabase
    .from('pet_interactions')
    .insert({ couple_key: coupleKey, user_id: userId, action })
    .select('*')
    .single()

  if (insertError) {
    return { success: false, message: `互动记录保存失败：${insertError.message}` }
  }

  return {
    success: true,
    message: `${config.message}，成长 +${config.growthGain}`,
    pet: updatedPet as CouplePet,
    interaction: interaction as PetInteraction,
    leveledUp: stageAfter.index > stageBefore.index,
    newStageLabel: stageAfter.label,
  }
}

// ---------- 成长阶段（对齐 3 张形象图） ----------

/** 幼犬 0 / 少年犬 120 / 成年德牧 360；两人满额照顾每天成长上限 38，约 1-2 周一阶 */
export const PET_STAGE_THRESHOLDS = [0, 120, 360]

export function getPetStage(growth: number) {
  if (growth >= 360) {
    return { index: 2, label: '成年德牧', min: 360, next: null as number | null }
  }
  if (growth >= 120) {
    return { index: 1, label: '少年犬', min: 120, next: 360 as number | null }
  }
  return { index: 0, label: '幼犬', min: 0, next: 120 as number | null }
}

export function getPetGrowthProgress(growth: number) {
  const stage = getPetStage(growth)
  if (!stage.next) {
    // 成年后仍按 240 点进度做体型放大插值，满了停在最大体型
    const current = growth - stage.min
    return {
      stage,
      progress: Math.min(Math.round((current / 240) * 100), 100),
      current,
      needed: 0,
    }
  }

  const current = growth - stage.min
  const needed = stage.next - stage.min
  return {
    stage,
    progress: Math.min(Math.round((current / needed) * 100), 100),
    current,
    needed,
  }
}

export function getPetMoodText(stats: PetStats) {
  if (stats.hunger < 25) return '有点饿了，正在等饭饭 🍚'
  if (stats.happiness < 25) return '有点无聊，想和你们玩 🎾'
  if (stats.cleanliness < 25) return '身上脏脏的，该洗澡啦 🛁'
  if (stats.hunger > 70 && stats.happiness > 70 && stats.cleanliness > 70) {
    return '被照顾得很好，尾巴摇个不停 💚'
  }
  return '乖乖趴在你们的小窝旁'
}

export function getFallbackPet(coupleKey: string, userId: string, partnerId: string): CouplePet {
  const [user1Id, user2Id] = [userId, partnerId].sort()

  return {
    id: '',
    couple_key: coupleKey,
    user1_id: user1Id,
    user2_id: user2Id,
    name: '阿凛',
    species: 'german_shepherd',
    growth: 0,
    hunger: 70,
    happiness: 70,
    cleanliness: 80,
    last_fed_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
}
