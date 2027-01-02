'use client';

// 「行动」页：项目 + 任务合并的全景规划台。
// 首页今日待办是「今天执行台」，这里按项目分组看全部任务（无项目任务不在此显示），不设「今天」区。
// 带习惯标签的任务勾选完成时自动给该习惯打卡。

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { User } from '@supabase/supabase-js';
import type { Project } from '@/lib/types/database';
import type { Task } from '@/lib/types/task';
import TagPicker, { type TagHabit, type TagValue } from '../components/TagPicker';
import { autoCheckinHabitToday, shanghaiTodayStr } from '@/lib/services/habitAutoCheckin';

type Filter = 'all' | 'week' | 'later' | 'done';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'week', label: '本周' },
  { key: 'later', label: '以后' },
  { key: 'done', label: '已完成' },
];

const STATUS_LABELS: Record<Project['status'], string> = {
  pending: '待开始',
  in_progress: '进行中',
  completed: '已完成',
};

const daysUntil = (dateStr: string, today: string) => {
  const a = Date.parse(`${today}T00:00:00+08:00`);
  const b = Date.parse(`${dateStr}T00:00:00+08:00`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
};

const fmtDate = (dateStr?: string | null) => {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  return y && m && d ? `${y}年${m}月${d}日` : dateStr;
};

const card =
  'rounded-2xl border border-[#78aa78]/30 bg-white/90 p-4 shadow-[6px_8px_16px_rgba(46,94,52,0.16)] backdrop-blur';

// 项目主题色（按项目顺序轮换）：主色 / 浅色底 / 徽标文字色
const PROJECT_COLORS = [
  { main: '#2e5e34', light: '#e3f0dd', text: '#2e5e34' },
  { main: '#5b8fd6', light: '#e3edfa', text: '#35619e' },
  { main: '#e8a13c', light: '#fff3d6', text: '#9a6b12' },
  { main: '#b07cc6', light: '#f0e6f7', text: '#7d4f96' },
  { main: '#d66b6b', light: '#fbe7e7', text: '#a13d3d' },
  { main: '#4aa3a2', light: '#e0f2f1', text: '#2f6f6e' },
];
type ProjectColor = (typeof PROJECT_COLORS)[number];
const input =
  'min-w-0 w-full rounded-xl border border-[#78aa78]/40 bg-white/80 px-2.5 py-2 text-sm text-[#1d3320] outline-none focus:border-[#5a9367]';
const label = 'mb-1 block text-xs font-bold text-[#3d6b42]';
const primaryBtn =
  'w-full rounded-full bg-gradient-to-br from-[#2e5e34] to-[#5a9367] py-2.5 text-sm font-bold text-white disabled:opacity-50';
const delBtn = 'flex-none px-1 text-sm leading-none text-[#b3c4b3] hover:text-[#b31e1e]';

export default function ActionPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [today] = useState(shanghaiTodayStr);
  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [habits, setHabits] = useState<TagHabit[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [menuProjectId, setMenuProjectId] = useState<number | null>(null);

  // 新建弹窗
  const [createOpen, setCreateOpen] = useState(false);
  const [createTab, setCreateTab] = useState<'task' | 'project'>('task');
  const [taskForm, setTaskForm] = useState({ title: '', date: today });
  const [taskTag, setTaskTag] = useState<TagValue>({ projectId: null, habitId: null });
  const [projectForm, setProjectForm] = useState({
    title: '',
    description: '',
    start_date: today,
    end_date: '',
  });
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(
    async (userId: string) => {
      const [projectRes, taskRes, habitRes] = await Promise.allSettled([
        supabase.from('projects').select('*').eq('user_id', userId),
        supabase
          .from('tasks')
          .select('*')
          .eq('user_id', userId)
          .order('date', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('habits')
          .select('id, name, icon')
          .eq('user_id', userId)
          .eq('is_active', true)
          .order('name'),
      ]);
      if (projectRes.status === 'fulfilled' && !projectRes.value.error) {
        setProjects((projectRes.value.data ?? []) as Project[]);
      }
      if (taskRes.status === 'fulfilled' && !taskRes.value.error) {
        setTasks((taskRes.value.data ?? []) as Task[]);
      }
      if (habitRes.status === 'fulfilled' && !habitRes.value.error) {
        setHabits((habitRes.value.data ?? []) as TagHabit[]);
      }
      setLoading(false);
    },
    [supabase]
  );

  useEffect(() => {
    const init = async () => {
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();
      if (!currentUser) {
        router.push('/login');
        return;
      }
      setUser(currentUser);
      await load(currentUser.id);
    };
    void init();
  }, [router, supabase, load]);

  const habitById = useMemo(() => new Map(habits.map((h) => [h.id, h])), [habits]);

  const matchesFilter = useCallback(
    (task: Task) => {
      const done = task.status === 'completed';
      if (filter === 'done') return done;
      if (done) return false;
      if (filter === 'all') return true;
      const left = daysUntil(task.date, today);
      if (left === null) return filter === 'week';
      return filter === 'week' ? left <= 6 : left > 6;
    },
    [filter, today]
  );

  const sortedProjects = useMemo(
    () =>
      [...projects].sort((a, b) => {
        if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
        const aDone = a.status === 'completed';
        const bDone = b.status === 'completed';
        if (aDone !== bDone) return aDone ? 1 : -1;
        return (a.end_date || '9999').localeCompare(b.end_date || '9999');
      }),
    [projects]
  );

  const visibleProjects = sortedProjects.filter((project) => {
    if (filter === 'done') {
      return tasks.some((t) => t.project_id === project.id && t.status === 'completed');
    }
    if (project.status === 'completed') return false;
    if (filter === 'all') return true;
    return tasks.some((t) => t.project_id === project.id && matchesFilter(t));
  });

  const unfinishedCount = tasks.filter((t) => t.status !== 'completed').length;

  // ---- 任务操作 ----
  const toggleTask = async (task: Task) => {
    const next = task.status === 'completed' ? 'pending' : 'completed';
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)));
    const { error } = await supabase
      .from('tasks')
      .update({ status: next, completed_at: next === 'completed' ? new Date().toISOString() : null })
      .eq('id', task.id);
    if (error) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
      alert(`操作失败：${error.message}`);
      return;
    }
    // 带习惯标签的任务完成 → 自动打卡（取消完成不撤销打卡），后台跑不阻塞
    if (next === 'completed' && task.habit_id && user) {
      void autoCheckinHabitToday(supabase, user.id, task.habit_id).catch((checkinError) => {
        alert(
          `任务已完成，但自动打卡失败：${
            checkinError instanceof Error ? checkinError.message : '未知错误'
          }`
        );
      });
    }
  };

  const deleteTask = async (task: Task) => {
    const prev = tasks;
    setTasks((list) => list.filter((t) => t.id !== task.id));
    const { error } = await supabase.from('tasks').delete().eq('id', task.id);
    if (error) {
      setTasks(prev);
      alert(`删除失败：${error.message}`);
    }
  };

  const openCreateTask = (projectId: number | null = null) => {
    setCreateTab('task');
    setTaskForm({ title: '', date: today });
    setTaskTag({ projectId, habitId: null });
    setCreateOpen(true);
  };

  const createTask = async () => {
    const title = taskForm.title.trim();
    if (!title || !user || saving) return;
    const date = taskForm.date || today;
    const tag = taskTag;
    setCreateOpen(false);
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const tempTask = {
      id: tempId,
      user_id: user.id,
      title,
      date,
      status: 'pending',
      priority: 'medium',
      tags: [],
      project_id: tag.projectId ?? undefined,
      habit_id: tag.habitId ?? undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as Task;
    setTasks((list) => [...list, tempTask]);
    const { data, error } = await supabase
      .from('tasks')
      .insert([
        {
          user_id: user.id,
          title,
          date,
          status: 'pending',
          priority: 'medium',
          tags: [],
          project_id: tag.projectId,
          habit_id: tag.habitId,
        },
      ])
      .select()
      .single();
    if (error) {
      setTasks((list) => list.filter((t) => t.id !== tempId));
      alert(`新建失败：${error.message}`);
      return;
    }
    if (data) {
      setTasks((list) => list.map((t) => (t.id === tempId ? (data as Task) : t)));
    }
  };

  // ---- 项目操作 ----
  const createProject = async () => {
    const title = projectForm.title.trim();
    if (!title || !user || saving) return;
    const form = projectForm;
    setProjectForm({ title: '', description: '', start_date: today, end_date: '' });
    setCreateOpen(false);
    // 临时负数 id 先上屏，成功换真实行，失败移除
    const tempId = -Date.now();
    const tempProject = {
      id: tempId,
      user_id: user.id,
      title,
      description: form.description.trim(),
      start_date: form.start_date || today,
      end_date: form.end_date || form.start_date || today,
      total_tasks: 0,
      priority: 'medium',
      status: 'pending',
      is_shared: false,
      is_pinned: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as Project;
    setProjects((list) => [...list, tempProject]);
    const { data, error } = await supabase
      .from('projects')
      .insert({
        user_id: user.id,
        title,
        description: form.description.trim(),
        start_date: form.start_date || today,
        end_date: form.end_date || form.start_date || today,
        total_tasks: 0,
        priority: 'medium',
        status: 'pending',
        is_shared: false,
      })
      .select()
      .single();
    if (error) {
      setProjects((list) => list.filter((pr) => pr.id !== tempId));
      alert(`创建项目失败：${error.message}`);
      return;
    }
    if (data) {
      setProjects((list) => list.map((pr) => (pr.id === tempId ? (data as Project) : pr)));
    }
  };

  const saveProjectEdit = async () => {
    if (!editingProject || !user || saving) return;
    const edited = editingProject;
    const prev = projects;
    setEditingProject(null);
    setProjects((list) =>
      list.map((pr) =>
        pr.id === edited.id
          ? {
              ...pr,
              title: edited.title.trim(),
              description: edited.description ?? '',
              start_date: edited.start_date,
              end_date: edited.end_date,
              status: edited.status,
            }
          : pr
      )
    );
    const { error } = await supabase
      .from('projects')
      .update({
        title: edited.title.trim(),
        description: edited.description ?? '',
        start_date: edited.start_date,
        end_date: edited.end_date,
        status: edited.status,
      })
      .eq('id', edited.id)
      .eq('user_id', user.id);
    if (error) {
      setProjects(prev);
      alert(`保存失败：${error.message}`);
    }
  };

  const togglePin = async (project: Project) => {
    setMenuProjectId(null);
    const pinned = project.status === 'completed' ? false : !project.is_pinned;
    setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, is_pinned: pinned } : p)));
    const { error } = await supabase
      .from('projects')
      .update({ is_pinned: pinned })
      .eq('id', project.id)
      .eq('user_id', user?.id ?? '');
    if (error) {
      setProjects((prev) => prev.map((p) => (p.id === project.id ? project : p)));
      alert(`更新置顶状态失败：${error.message}`);
    }
  };

  const deleteProject = async (project: Project) => {
    setMenuProjectId(null);
    if (!window.confirm(`确定删除项目「${project.title}」吗？项目下的任务不会被删除。`)) return;
    const prev = projects;
    setProjects((list) => list.filter((pr) => pr.id !== project.id));
    const { error } = await supabase.from('projects').delete().eq('id', project.id);
    if (error) {
      setProjects(prev);
      alert(`删除项目失败：${error.message}`);
    }
  };

  // ---- 渲染小件 ----
  const dateBadge = (task: Task) => {
    const left = daysUntil(task.date, today);
    if (task.status === 'completed') {
      return <span className="flex-none text-[11px] text-[#9ab59d]">{fmtDate(task.date).slice(5)}</span>;
    }
    if (left === null) return null;
    if (left < 0)
      return (
        <span className="flex-none rounded-full bg-[#fde8e8] px-2 py-0.5 text-[11px] font-bold text-[#b31e1e]">
          已过期
        </span>
      );
    if (left === 0)
      return (
        <span className="flex-none rounded-full bg-[#e3f0dd] px-2 py-0.5 text-[11px] font-bold text-[#2e5e34]">
          今天
        </span>
      );
    if (left === 1)
      return (
        <span className="flex-none rounded-full bg-[#fdeeda] px-2 py-0.5 text-[11px] font-bold text-[#b3541e]">
          明天
        </span>
      );
    return <span className="flex-none text-[11px] text-[#7a9a7d]">{fmtDate(task.date).slice(5)}</span>;
  };

  const taskRow = (task: Task, color: ProjectColor, isLast: boolean, showLine: boolean) => {
    const done = task.status === 'completed';
    const habit = task.habit_id ? habitById.get(task.habit_id) : undefined;
    return (
      <div key={task.id} className="relative flex items-center gap-2 py-2 text-[15px]">
        {showLine && !isLast && (
          <span
            aria-hidden
            className="absolute left-[12px] top-1/2 h-full w-[2px] rounded-full opacity-35"
            style={{ backgroundColor: color.main }}
          />
        )}
        <button
          type="button"
          aria-label={done ? '标记未完成' : '标记完成'}
          onClick={() => void toggleTask(task)}
          className="relative z-10 grid h-8 w-[26px] flex-none place-items-center"
        >
          <span
            className="grid h-[14px] w-[14px] place-items-center rounded-full border-2 text-[9px] leading-none text-white"
            style={{
              borderColor: color.main,
              backgroundColor: done ? color.main : '#fff',
            }}
          >
            {done ? '✓' : ''}
          </span>
        </button>
        <span className={`min-w-0 flex-1 ${done ? 'text-[#93a894] line-through' : 'font-medium'}`}>
          {task.title}
        </span>
        {habit && (
          <span className="flex-none rounded-full bg-[#fff3d6] px-2 py-0.5 text-[11px] font-bold text-[#9a6b12]">
            {habit.icon} {habit.name}
          </span>
        )}
        {dateBadge(task)}
        <button type="button" aria-label="删除任务" onClick={() => void deleteTask(task)} className={delBtn}>
          ✕
        </button>
      </div>
    );
  };

  const taskList = (list: Task[], color: ProjectColor) => (
    <div className="relative">
      {list.map((task, i) => taskRow(task, color, i === list.length - 1, list.length >= 2))}
    </div>
  );

  const remainingBadge = (project: Project, color: ProjectColor) => {
    if (project.status === 'completed') {
      return (
        <span
          className="flex-none rounded-full px-2.5 py-0.5 text-[11px] font-bold"
          style={{ backgroundColor: color.light, color: color.text }}
        >
          已完成
        </span>
      );
    }
    const left = project.end_date ? daysUntil(project.end_date, today) : null;
    if (left === null) return null;
    const text = left < 0 ? `已过期 ${-left} 天` : left === 0 ? '今天截止' : `还剩 ${left} 天`;
    return (
      <span
        className="flex-none rounded-full px-2.5 py-0.5 text-[11px] font-bold"
        style={
          left < 0
            ? { backgroundColor: '#fde8e8', color: '#b31e1e' }
            : { backgroundColor: color.light, color: color.text }
        }
      >
        {text}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-b-2 border-[#2e5e34]" />
          <p className="font-light text-[#3d6b42]">加载中...</p>
        </div>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-6 text-[#1d3320] sm:px-6 sm:py-10 lg:max-w-[1400px] lg:px-8">
      {/* 顶部 */}
      <div className="mb-3.5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold">行动</h1>
          <p className="mt-0.5 text-xs text-[#7a9a7d]">
            全部任务与项目 · 共 {unfinishedCount} 件未完成
          </p>
        </div>
        <button
          type="button"
          aria-label="新建"
          onClick={() => {
            setCreateTab('task');
            setTaskForm({ title: '', date: today });
            setTaskTag({ projectId: null, habitId: null });
            setCreateOpen(true);
          }}
          className="flex-none rounded-full bg-gradient-to-br from-[#2e5e34] to-[#5a9367] px-3.5 py-1.5 text-[13px] font-bold text-white"
        >
          +
        </button>
      </div>

      {/* 筛选 */}
      <div className="mb-3 flex gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`rounded-full border px-3.5 py-1 text-[13px] ${
              filter === f.key
                ? 'border-[#2e5e34] bg-[#2e5e34] font-bold text-white'
                : 'border-[#78aa78]/45 bg-white/80 text-[#3d6b42]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* 项目卡 */}
      <div className="lg:columns-2 lg:gap-4">
        {visibleProjects.map((project) => {
          const projectTasks = tasks.filter((t) => t.project_id === project.id);
          const doneCount = projectTasks.filter((t) => t.status === 'completed').length;
          const shownTasks = projectTasks.filter(matchesFilter);
          const percent = projectTasks.length
            ? Math.round((doneCount / projectTasks.length) * 100)
            : 0;
          const color =
            PROJECT_COLORS[
              Math.max(0, sortedProjects.findIndex((p) => p.id === project.id)) %
                PROJECT_COLORS.length
            ];
          return (
            <section key={project.id} className={`${card} mb-3 break-inside-avoid lg:mb-4`}>
              {/* 简介区：点进项目详情 */}
              <div className="relative">
                <Link href={`/dashboard/projects/${project.id}`} className="block">
                  <div className="flex items-center gap-2 pr-7">
                    <span
                      aria-hidden
                      className="h-[9px] w-[9px] flex-none rounded-full"
                      style={{ backgroundColor: color.main }}
                    />
                    <h2 className="min-w-0 flex-1 text-[17px] font-extrabold">
                      {project.is_pinned ? '📌 ' : ''}
                      {project.title}
                    </h2>
                    {remainingBadge(project, color)}
                  </div>
                  {project.description ? (
                    <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[#5a7a5e]">
                      {project.description}
                    </p>
                  ) : null}
                  <p className="mt-1 text-xs text-[#7a9a7d]">
                    {fmtDate(project.start_date)} → {fmtDate(project.end_date)} ·{' '}
                    {STATUS_LABELS[project.status]}
                  </p>
                </Link>
                {/* 小菜单：置顶/编辑/删除 */}
                <button
                  type="button"
                  aria-label="项目菜单"
                  onClick={() =>
                    setMenuProjectId(menuProjectId === project.id ? null : project.id)
                  }
                  className="absolute right-0 top-0 flex-none px-1 text-base leading-none text-[#7a9a7d]"
                >
                  ⋯
                </button>
                {menuProjectId === project.id && (
                  <div className="absolute right-0 top-6 z-20 w-32 rounded-xl border border-[#78aa78]/35 bg-white py-1 shadow-[0_8px_24px_rgba(46,94,52,0.18)]">
                    <button
                      type="button"
                      onClick={() => void togglePin(project)}
                      className="block w-full px-3 py-2 text-left text-sm text-[#1d3320] hover:bg-[#eef6ea]"
                    >
                      {project.is_pinned ? '取消置顶' : '📌 置顶'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuProjectId(null);
                        setEditingProject({ ...project });
                      }}
                      className="block w-full px-3 py-2 text-left text-sm text-[#1d3320] hover:bg-[#eef6ea]"
                    >
                      ✎ 编辑项目
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteProject(project)}
                      className="block w-full px-3 py-2 text-left text-sm text-[#b31e1e] hover:bg-[#fde8e8]"
                    >
                      删除项目
                    </button>
                  </div>
                )}
              </div>

              {/* 进度 */}
              <div className="mt-2.5 flex items-center gap-2">
                <div
                  className="h-[5px] flex-1 rounded-full"
                  style={{ backgroundColor: color.light }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${percent}%`, backgroundColor: color.main }}
                  />
                </div>
                <span className="flex-none text-xs font-bold" style={{ color: color.text }}>
                  {doneCount}/{projectTasks.length}
                </span>
              </div>

              {/* 项目任务 */}
              <div className="mt-1.5">
                {shownTasks.length === 0 ? (
                  <p className="border-t border-dashed border-[#78aa78]/25 py-2 text-[13px] text-[#93a894]">
                    {filter === 'done' ? '暂无已完成任务' : '暂无任务'}
                  </p>
                ) : (
                  taskList(shownTasks, color)
                )}
              </div>
              <button
                type="button"
                onClick={() => openCreateTask(project.id)}
                className="mt-1 text-[13px] font-bold text-[#3d6b42]"
              >
                + 给这个项目加任务
              </button>
            </section>
          );
        })}


        {visibleProjects.length === 0 && (
          <p className="py-8 text-center text-sm text-[#93a894]">这个筛选下暂无任务</p>
        )}
      </div>

      {/* 新建弹窗（底部抽屉） */}
      {createOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/30 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-[22px] border border-[#78aa78]/35 bg-[#f7fbf4] px-5 pt-5 shadow-[0_12px_36px_rgba(46,94,52,0.25)] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#cfe3c8] sm:hidden" />
            <div className="mb-3 flex items-center justify-between">
              <div className="flex gap-1.5">
                {(
                  [
                    { key: 'task', label: '新建任务' },
                    { key: 'project', label: '新建项目' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCreateTab(tab.key)}
                    className={`rounded-full border px-3.5 py-1 text-[13px] ${
                      createTab === tab.key
                        ? 'border-[#2e5e34] bg-[#2e5e34] font-bold text-white'
                        : 'border-[#78aa78]/45 bg-white text-[#3d6b42]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button type="button" aria-label="关闭" onClick={() => setCreateOpen(false)} className={delBtn}>
                ✕
              </button>
            </div>

            {createTab === 'task' ? (
              <div className="space-y-3">
                <label className="block">
                  <span className={label}>任务内容</span>
                  <input
                    autoFocus
                    className={input}
                    placeholder="新建任务…"
                    value={taskForm.title}
                    onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                    onKeyDown={(e) => e.key === 'Enter' && void createTask()}
                  />
                </label>
                <label className="block">
                  <span className={label}>日期</span>
                  <input
                    type="date"
                    className={input}
                    value={taskForm.date}
                    onChange={(e) => setTaskForm({ ...taskForm, date: e.target.value })}
                  />
                </label>
                <TagPicker
                  projects={sortedProjects.filter((p) => p.status !== 'completed')}
                  habits={habits}
                  value={taskTag}
                  onChange={setTaskTag}
                />
                <div className="sticky bottom-0 z-10 -mx-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  <button type="button" disabled={saving} onClick={() => void createTask()} className={primaryBtn}>
                    创建任务
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="block">
                  <span className={label}>项目名称</span>
                  <input
                    autoFocus
                    className={input}
                    placeholder="例如：完成毕业论文"
                    value={projectForm.title}
                    onChange={(e) => setProjectForm({ ...projectForm, title: e.target.value })}
                  />
                </label>
                <label className="block">
                  <span className={label}>一两句介绍</span>
                  <textarea
                    className={input}
                    rows={2}
                    placeholder="这个项目要达成什么？"
                    value={projectForm.description}
                    onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className={label}>开始日期</span>
                    <input
                      type="date"
                      className={input}
                      value={projectForm.start_date}
                      onChange={(e) => setProjectForm({ ...projectForm, start_date: e.target.value })}
                    />
                  </label>
                  <label className="block">
                    <span className={label}>截止日期</span>
                    <input
                      type="date"
                      className={input}
                      value={projectForm.end_date}
                      onChange={(e) => setProjectForm({ ...projectForm, end_date: e.target.value })}
                    />
                  </label>
                </div>
                <div className="sticky bottom-0 z-10 -mx-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  <button type="button" disabled={saving} onClick={() => void createProject()} className={primaryBtn}>
                    创建项目
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 编辑项目弹窗 */}
      {editingProject && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/30 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setEditingProject(null)}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-[22px] border border-[#78aa78]/35 bg-[#f7fbf4] px-5 pt-5 shadow-[0_12px_36px_rgba(46,94,52,0.25)] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#cfe3c8] sm:hidden" />
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#2e5e34]">编辑项目</h3>
              <button type="button" aria-label="关闭" onClick={() => setEditingProject(null)} className={delBtn}>
                ✕
              </button>
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className={label}>项目名称</span>
                <input
                  className={input}
                  value={editingProject.title}
                  onChange={(e) => setEditingProject({ ...editingProject, title: e.target.value })}
                />
              </label>
              <label className="block">
                <span className={label}>一两句介绍</span>
                <textarea
                  className={input}
                  rows={2}
                  value={editingProject.description ?? ''}
                  onChange={(e) => setEditingProject({ ...editingProject, description: e.target.value })}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className={label}>开始日期</span>
                  <input
                    type="date"
                    className={input}
                    value={editingProject.start_date ?? ''}
                    onChange={(e) => setEditingProject({ ...editingProject, start_date: e.target.value })}
                  />
                </label>
                <label className="block">
                  <span className={label}>截止日期</span>
                  <input
                    type="date"
                    className={input}
                    value={editingProject.end_date ?? ''}
                    onChange={(e) => setEditingProject({ ...editingProject, end_date: e.target.value })}
                  />
                </label>
              </div>
              <div>
                <span className={label}>状态</span>
                <div className="flex gap-1.5">
                  {(Object.keys(STATUS_LABELS) as Project['status'][]).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setEditingProject({ ...editingProject, status })}
                      className={`rounded-full border px-3.5 py-1 text-[13px] ${
                        editingProject.status === status
                          ? 'border-[#2e5e34] bg-[#2e5e34] font-bold text-white'
                          : 'border-[#78aa78]/45 bg-white text-[#3d6b42]'
                      }`}
                    >
                      {STATUS_LABELS[status]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="sticky bottom-0 z-10 -mx-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <button type="button" disabled={saving} onClick={() => void saveProjectEdit()} className={primaryBtn}>
                  保存
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
