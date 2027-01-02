'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import type { Habit, HabitFormData } from '@/lib/types/habit';
import HabitCard from './components/HabitCard';
import HabitForm from './components/HabitForm';
import { addExpForHabitCheckin, removeExpForHabitCheckin } from '@/lib/services/expService';

const MAKEUP_CHECKIN_LIMIT_PER_MONTH = 5;
const MAKEUP_NOTE_PREFIX = '补打卡｜';

type SupabaseErrorLike = {
  message?: string;
};

type HabitCheckinDateRow = {
  checkin_date: string;
};

function getShanghaiDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function getShanghaiMonthRange(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  return {
    startIso: new Date(`${year}-${String(month).padStart(2, '0')}-01T00:00:00.000+08:00`).toISOString(),
    endIso: new Date(`${nextYear}-${String(nextMonth).padStart(2, '0')}-01T00:00:00.000+08:00`).toISOString(),
  };
}

function addDays(dateStr: string, days: number) {
  const date = new Date(`${dateStr}T00:00:00+08:00`);
  date.setDate(date.getDate() + days);
  return getShanghaiDate(date);
}

function calculateHabitStats(checkins: HabitCheckinDateRow[], today = getShanghaiDate()) {
  const uniqueDates = Array.from(new Set(checkins.map((checkin) => checkin.checkin_date))).sort();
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

function getErrorMessage(error: unknown) {
  if (typeof error === 'object' && error && 'message' in error) {
    return (error as SupabaseErrorLike).message || '未知错误';
  }

  return '未知错误';
}

export default function HabitsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [monthlyMakeupUsed, setMonthlyMakeupUsed] = useState(0);
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const loadHabits = useCallback(async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('habits')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setHabits(data || []);
    } catch (error) {
      console.error('加载习惯失败:', error);
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const loadMonthlyMakeupUsage = useCallback(async (userId: string) => {
    const { startIso, endIso } = getShanghaiMonthRange();

    const { count, error } = await supabase
      .from('habit_checkins')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .ilike('note', `${MAKEUP_NOTE_PREFIX}%`)
      .gte('created_at', startIso)
      .lt('created_at', endIso);

    if (error) {
      console.error('加载补打卡次数失败:', error);
      return;
    }

    setMonthlyMakeupUsed(count || 0);
  }, [supabase]);

  const updateHabitState = useCallback((updatedHabit: Habit) => {
    setHabits((currentHabits) => (
      currentHabits.map((habit) => (habit.id === updatedHabit.id ? updatedHabit : habit))
    ));
  }, []);

  const recalculateHabitStats = useCallback(async (habitId: string) => {
    const { data: checkins, error: checkinsError } = await supabase
      .from('habit_checkins')
      .select('checkin_date')
      .eq('habit_id', habitId)
      .order('checkin_date', { ascending: true });

    if (checkinsError) throw checkinsError;

    const stats = calculateHabitStats((checkins || []) as HabitCheckinDateRow[]);
    const { data: updatedHabit, error: updateError } = await supabase
      .from('habits')
      .update(stats)
      .eq('id', habitId)
      .select()
      .single();

    if (updateError) throw updateError;

    updateHabitState(updatedHabit as Habit);
    return updatedHabit as Habit;
  }, [supabase, updateHabitState]);

  useEffect(() => {
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login');
        return;
      }
      setUser(user);
      await Promise.all([
        loadHabits(user.id),
        loadMonthlyMakeupUsage(user.id),
      ]);
    };

    getUser();
  }, [loadHabits, loadMonthlyMakeupUsage, router, supabase]);

  const handleCreateHabit = async (formData: HabitFormData) => {
    if (!user) return;
    setShowCreateModal(false);
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const tempHabit = {
      ...formData,
      id: tempId,
      user_id: user.id,
      current_streak: 0,
      longest_streak: 0,
      total_checkins: 0,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as Habit;
    setHabits((list) => [tempHabit, ...list]);
    const { data, error } = await supabase
      .from('habits')
      .insert([
        {
          ...formData,
          user_id: user.id,
          current_streak: 0,
          longest_streak: 0,
          total_checkins: 0,
          is_active: true,
        },
      ])
      .select()
      .single();
    if (error) {
      setHabits((list) => list.filter((h) => h.id !== tempId));
      alert(`创建习惯失败：${getErrorMessage(error) || '请检查数据库是否已正确设置'}`);
      return;
    }
    if (data) {
      setHabits((list) => list.map((h) => (h.id === tempId ? (data as Habit) : h)));
    }
  };

  const handleUpdateHabit = async (formData: HabitFormData) => {
    if (!editingHabit) return;
    const editId = editingHabit.id;
    const prev = habits;
    setEditingHabit(null);
    setHabits((list) => list.map((h) => (h.id === editId ? { ...h, ...formData } : h)));
    const { data, error } = await supabase
      .from('habits')
      .update(formData)
      .eq('id', editId)
      .select()
      .single();
    if (error) {
      setHabits(prev);
      alert('更新习惯失败，请重试');
      return;
    }
    if (data) {
      setHabits((list) => list.map((h) => (h.id === editId ? (data as Habit) : h)));
    }
  };

  const handleDeleteHabit = async (habitId: string) => {
    const prev = habits;
    setHabits((list) => list.filter((h) => h.id !== habitId));
    const { error } = await supabase
      .from('habits')
      .update({ is_active: false })
      .eq('id', habitId);
    if (error) {
      setHabits(prev);
      alert('删除习惯失败，请重试');
    }
  };

  const handleCheckin = async (
    habitId: string,
    note?: string,
    checkinDate = getShanghaiDate(),
    isMakeup = false
  ) => {
    if (!user) return false;

    const today = getShanghaiDate();
    const now = new Date().toLocaleTimeString('en-GB', {
      hour12: false,
      timeZone: 'Asia/Shanghai',
    });

    if (isMakeup) {
      if (checkinDate >= today) {
        alert('补打卡只能选择今天之前的日期');
        return false;
      }
      if (monthlyMakeupUsed >= MAKEUP_CHECKIN_LIMIT_PER_MONTH) {
        alert('本月补打卡次数已经用完啦');
        return false;
      }
    }

    // 乐观更新统计，界面立刻变；后台校验+写入，失败回滚
    const prevHabits = habits;
    const prevMakeupUsed = monthlyMakeupUsed;
    setHabits((list) =>
      list.map((h) => {
        if (h.id !== habitId) return h;
        if (checkinDate === today) {
          const streak =
            h.last_checkin_date === addDays(today, -1) ? h.current_streak + 1 : 1;
          return {
            ...h,
            current_streak: streak,
            longest_streak: Math.max(h.longest_streak, streak),
            total_checkins: h.total_checkins + 1,
            last_checkin_date: today,
          };
        }
        return { ...h, total_checkins: h.total_checkins + 1 };
      })
    );
    if (isMakeup) setMonthlyMakeupUsed((n) => n + 1);
    showCheckinSuccess(isMakeup ? '补打卡成功' : '打卡成功');

    try {
      const { data: existingCheckin, error: existingError } = await supabase
        .from('habit_checkins')
        .select('id')
        .eq('habit_id', habitId)
        .eq('checkin_date', checkinDate)
        .maybeSingle();
      if (existingError) throw existingError;
      if (existingCheckin) {
        setHabits(prevHabits);
        setMonthlyMakeupUsed(prevMakeupUsed);
        alert(isMakeup ? '这一天已经打卡过了！' : '今天已经打卡过了！');
        return false;
      }

      const { error: checkinError } = await supabase.from('habit_checkins').insert({
        habit_id: habitId,
        user_id: user.id,
        checkin_date: checkinDate,
        checkin_time: now,
        note: isMakeup ? `${MAKEUP_NOTE_PREFIX}${note?.trim() || '无备注'}` : note,
        auto_checkin: false,
      });
      if (checkinError) throw checkinError;

      // 经验、统计重算、补卡用量互不依赖，并行后台跑
      const [expResult] = await Promise.all([
        addExpForHabitCheckin(user.id),
        recalculateHabitStats(habitId),
        isMakeup ? loadMonthlyMakeupUsage(user.id) : Promise.resolve(),
      ]);
      if (expResult.success && expResult.leveledUp) {
        alert(`🎉 恭喜升级到 Lv.${expResult.newLevel}！`);
      }
      return true;
    } catch (error) {
      console.error('打卡失败:', error);
      setHabits(prevHabits);
      setMonthlyMakeupUsed(prevMakeupUsed);
      alert('打卡失败，请重试');
      return false;
    }
  };

  const handleCancelCheckin = async (habitId: string, checkinDate: string) => {
    if (!user) return false;
    const today = getShanghaiDate();

    // 乐观更新统计；若最终是「转自动打卡保留」或失败，再回滚
    const prevHabits = habits;
    const prevMakeupUsed = monthlyMakeupUsed;
    setHabits((list) =>
      list.map((h) => {
        if (h.id !== habitId) return h;
        if (checkinDate === today) {
          return {
            ...h,
            current_streak: Math.max(h.current_streak - 1, 0),
            total_checkins: Math.max(h.total_checkins - 1, 0),
            last_checkin_date: addDays(today, -1),
          };
        }
        return { ...h, total_checkins: Math.max(h.total_checkins - 1, 0) };
      })
    );
    const rollback = () => {
      setHabits(prevHabits);
      setMonthlyMakeupUsed(prevMakeupUsed);
    };

    try {
      const { data: existingCheckin, error: existingError } = await supabase
        .from('habit_checkins')
        .select('id, auto_checkin, note')
        .eq('habit_id', habitId)
        .eq('user_id', user.id)
        .eq('checkin_date', checkinDate)
        .maybeSingle();
      if (existingError) throw existingError;
      if (!existingCheckin) {
        rollback();
        alert('没有找到这一天的打卡记录');
        return false;
      }
      if (existingCheckin.note?.startsWith(MAKEUP_NOTE_PREFIX)) {
        setMonthlyMakeupUsed((n) => Math.max(n - 1, 0));
      }

      const { count: completedLinkedTasks, error: linkedTasksError } = await supabase
        .from('tasks')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('habit_id', habitId)
        .eq('date', checkinDate)
        .eq('status', 'completed');
      if (linkedTasksError) throw linkedTasksError;

      if ((completedLinkedTasks || 0) > 0) {
        if (existingCheckin.auto_checkin) {
          rollback();
          alert('这一天仍有已完成的关联任务，撤销任务完成后才能取消自动打卡。');
          return false;
        }
        const { error: conversionError } = await supabase
          .from('habit_checkins')
          .update({ auto_checkin: true, note: null })
          .eq('id', existingCheckin.id);
        if (conversionError) throw conversionError;
        // 打卡记录仍保留，统计回滚后后台重算校准
        rollback();
        await Promise.all([
          removeExpForHabitCheckin(user.id),
          recalculateHabitStats(habitId),
          existingCheckin.note?.startsWith(MAKEUP_NOTE_PREFIX)
            ? loadMonthlyMakeupUsage(user.id)
            : Promise.resolve(),
        ]);
        showCheckinSuccess('已撤销手动打卡；关联任务的自动打卡仍保留');
        return true;
      }

      const { error: deleteError } = await supabase
        .from('habit_checkins')
        .delete()
        .eq('id', existingCheckin.id);
      if (deleteError) throw deleteError;

      showCheckinSuccess('已取消打卡');
      await Promise.all([
        existingCheckin.auto_checkin
          ? Promise.resolve()
          : removeExpForHabitCheckin(user.id),
        recalculateHabitStats(habitId),
        existingCheckin.note?.startsWith(MAKEUP_NOTE_PREFIX)
          ? loadMonthlyMakeupUsage(user.id)
          : Promise.resolve(),
      ]);
      return true;
    } catch (error) {
      console.error('取消打卡失败:', error);
      rollback();
      alert('取消打卡失败，请重试');
      return false;
    }
  };

  const showCheckinSuccess = (message: string) => {
    const successDiv = document.createElement('div');
    successDiv.className = 'fixed inset-0 z-[70] flex items-center justify-center pointer-events-none';
    successDiv.innerHTML = `
      <div class="flex flex-col items-center gap-3 rounded-3xl bg-white/95 px-8 py-7 shadow-2xl border border-emerald-100">
        <div class="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-4xl font-light text-white">✓</div>
        <p class="text-lg font-medium text-gray-900">${message}</p>
      </div>
    `;
    document.body.appendChild(successDiv);
    setTimeout(() => {
      successDiv.remove();
    }, 2000);
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-b-2 border-[#2e5e34]"></div>
          <p className="font-light text-[#3d6b42]">加载中...</p>
        </div>
      </div>
    );
  }

  const today = getShanghaiDate();
  const [, todayMonth, todayDay] = today.split('-').map(Number);
  const makeupRemaining = Math.max(MAKEUP_CHECKIN_LIMIT_PER_MONTH - monthlyMakeupUsed, 0);
  const todayDoneCount = habits.filter((habit) => habit.last_checkin_date === today).length;
  const maxStreak = habits.reduce((max, habit) => Math.max(max, habit.current_streak), 0);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 text-[#1d3320] sm:px-6 sm:py-10 lg:max-w-[1400px] lg:px-8">
      {/* 顶部 */}
      <div className="mb-3.5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold">习惯</h1>
          <p className="mt-0.5 text-xs text-[#7a9a7d]">
            {todayMonth}月{todayDay}日 · 本月补卡剩 {makeupRemaining} 次
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="flex-none rounded-full bg-gradient-to-br from-[#2e5e34] to-[#5a9367] px-3.5 py-1.5 text-[13px] font-bold text-white"
        >
          +
        </button>
      </div>

      {/* 今日进度 */}
      {habits.length > 0 && (
        <div className="mb-3 flex items-center gap-3 rounded-2xl border border-[#78aa78]/35 bg-white/70 p-3.5 shadow-[0_4px_14px_rgba(70,120,70,0.10)] backdrop-blur">
          <div className="text-2xl font-extrabold text-[#2e5e34]">
            {todayDoneCount}/{habits.length}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-bold">今日已打卡</div>
            <div className="mt-1.5 h-[7px] rounded-full bg-[#e3f0dd]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2e5e34] to-[#5a9367] transition-all"
                style={{ width: `${habits.length ? (todayDoneCount / habits.length) * 100 : 0}%` }}
              />
            </div>
          </div>
          <div className="flex-none text-right text-xs text-[#7a9a7d]">
            最高连续
            <div className="text-[15px] font-bold text-[#2e5e34]">{maxStreak} 天</div>
          </div>
        </div>
      )}

      {/* 习惯列表 */}
      {habits.length === 0 ? (
        <div className="rounded-2xl border border-[#78aa78]/35 bg-white/70 p-10 text-center shadow-[0_4px_14px_rgba(70,120,70,0.10)] backdrop-blur">
          <div className="mb-3 text-4xl">🎯</div>
          <h3 className="mb-1.5 font-bold">还没有习惯</h3>
          <p className="mb-5 text-sm text-[#7a9a7d]">创建你的第一个习惯，开始坚持每一天</p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="rounded-full bg-gradient-to-br from-[#2e5e34] to-[#5a9367] px-5 py-2 text-sm font-bold text-white"
          >
            + 新建习惯
          </button>
        </div>
      ) : (
        <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
          {habits.map((habit) => (
            <HabitCard
              key={habit.id}
              habit={habit}
              onCheckin={handleCheckin}
              onCancelCheckin={handleCancelCheckin}
              onEdit={setEditingHabit}
              onDelete={handleDeleteHabit}
              makeupRemaining={makeupRemaining}
              makeupLimit={MAKEUP_CHECKIN_LIMIT_PER_MONTH}
            />
          ))}
        </div>
      )}

      {/* 习惯表单模态框 */}
      {(showCreateModal || editingHabit) && (
        <HabitForm
          habit={editingHabit || undefined}
          onSubmit={editingHabit ? handleUpdateHabit : handleCreateHabit}
          onCancel={() => {
            setShowCreateModal(false);
            setEditingHabit(null);
          }}
        />
      )}
    </main>
  );
}
