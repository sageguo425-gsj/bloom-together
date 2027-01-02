import type { SupabaseClient } from '@supabase/supabase-js';
import { addExpForHabitCheckin } from './expService';

// 带习惯标签的任务完成时自动打卡（首页待办 / 行动页共用）。
// 逻辑与 habits/page.tsx 的 handleCheckin 一致：查重 → insert habit_checkins
// → 加经验 → 按全部打卡记录重算 habits 统计字段。已打卡则不重复。

export function shanghaiTodayStr(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function addDays(dateStr: string, days: number) {
  const date = new Date(`${dateStr}T00:00:00+08:00`);
  date.setDate(date.getDate() + days);
  return shanghaiTodayStr(date);
}

function calculateHabitStats(checkinDates: string[], today: string) {
  const uniqueDates = Array.from(new Set(checkinDates)).sort();
  const totalCheckins = uniqueDates.length;
  const lastCheckinDate = uniqueDates[uniqueDates.length - 1] || null;

  let longestStreak = 0;
  let runningStreak = 0;
  let previousDate: string | null = null;
  for (const date of uniqueDates) {
    runningStreak = previousDate && addDays(previousDate, 1) === date ? runningStreak + 1 : 1;
    longestStreak = Math.max(longestStreak, runningStreak);
    previousDate = date;
  }

  let currentStreak = 0;
  if (lastCheckinDate && (lastCheckinDate === today || lastCheckinDate === addDays(today, -1))) {
    currentStreak = 1;
    for (let index = uniqueDates.length - 2; index >= 0; index -= 1) {
      if (addDays(uniqueDates[index], 1) !== uniqueDates[index + 1]) break;
      currentStreak += 1;
    }
  }

  return {
    current_streak: currentStreak,
    longest_streak: longestStreak,
    total_checkins: totalCheckins,
    last_checkin_date: lastCheckinDate,
  };
}

/** 给习惯打今天的卡；今天已打卡返回 false 不重复。失败抛错由调用方提示。 */
export async function autoCheckinHabitToday(
  supabase: SupabaseClient,
  userId: string,
  habitId: string
): Promise<boolean> {
  const today = shanghaiTodayStr();
  const now = new Date().toLocaleTimeString('en-GB', {
    hour12: false,
    timeZone: 'Asia/Shanghai',
  });

  const { data: existing, error: existingError } = await supabase
    .from('habit_checkins')
    .select('id')
    .eq('habit_id', habitId)
    .eq('checkin_date', today)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing) return false;

  const { error: checkinError } = await supabase.from('habit_checkins').insert({
    habit_id: habitId,
    user_id: userId,
    checkin_date: today,
    checkin_time: now,
    note: '任务完成自动打卡',
    auto_checkin: true,
  });
  if (checkinError) throw checkinError;

  await addExpForHabitCheckin(userId);

  const { data: checkins, error: listError } = await supabase
    .from('habit_checkins')
    .select('checkin_date')
    .eq('habit_id', habitId)
    .order('checkin_date', { ascending: true });
  if (listError) throw listError;

  const stats = calculateHabitStats(
    (checkins || []).map((c: { checkin_date: string }) => c.checkin_date),
    today
  );
  const { error: updateError } = await supabase.from('habits').update(stats).eq('id', habitId);
  if (updateError) throw updateError;
  return true;
}
