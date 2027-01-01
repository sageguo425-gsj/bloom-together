'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { TASK_TAG_LABELS, type Task, type TaskTag } from '@/lib/types/task';

// 新主页板块（与 Obsidian Homepage 对应）：
// 横幅 / 今日待办 / DDL / AI 订阅 / 论文工作台 / 记账
// 数据：tasks 表 + home_sync.payload（Muse 同步写入）；无同步数据时对应板块隐藏。

type Subscription = { name: string; note?: string; expire: string };
type Paper = { title: string; category?: string; status?: string };
type Accounting = {
  total_deposit?: number;
  month_expense?: number;
  today_expense?: number;
  month_balance?: number;
};
type HomePayload = {
  subscriptions?: Subscription[];
  papers?: Paper[];
  accounting?: Accounting;
};

const STAGES = ['选题构思', '文献综述', '确定框架', '初稿写作', '修改投稿', '已定稿'];

const shanghaiToday = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

const daysUntil = (dateStr: string, today: string) => {
  const a = Date.parse(`${today}T00:00:00+08:00`);
  const b = Date.parse(`${dateStr}T00:00:00+08:00`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
};

const syncLabel = (updatedAt: string | null) => {
  if (!updatedAt) return '尚未同步';
  const mins = Math.max(0, Math.floor((Date.now() - Date.parse(updatedAt)) / 60000));
  if (mins < 1) return '已与 Obsidian 同步 · 刚刚';
  if (mins < 60) return `已与 Obsidian 同步 · ${mins}分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `已与 Obsidian 同步 · ${hours}小时前`;
  return `已与 Obsidian 同步 · ${Math.floor(hours / 24)}天前`;
};

const money = (v?: number) =>
  typeof v === 'number' && Number.isFinite(v) ? `¥${v.toLocaleString('zh-CN')}` : '—';

export default function HomeSections({ userId }: { userId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [today] = useState(shanghaiToday);
  const [todayTasks, setTodayTasks] = useState<Task[]>([]);
  const [ddls, setDdls] = useState<Task[]>([]);
  const [payload, setPayload] = useState<HomePayload | null>(null);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [todayRes, ddlRes, syncRes] = await Promise.allSettled([
      supabase
        .from('tasks')
        .select('*')
        .eq('user_id', userId)
        .eq('date', today)
        .order('start_time', { ascending: true }),
      supabase
        .from('tasks')
        .select('*')
        .eq('user_id', userId)
        .eq('description', 'Obsidian DDL 同步')
        .neq('status', 'completed')
        .gte('date', today)
        .order('date', { ascending: true }),
      supabase.from('home_sync').select('payload,updated_at').eq('user_id', userId).maybeSingle(),
    ]);
    if (todayRes.status === 'fulfilled' && !todayRes.value.error) {
      setTodayTasks((todayRes.value.data ?? []) as Task[]);
    }
    if (ddlRes.status === 'fulfilled' && !ddlRes.value.error) {
      setDdls((ddlRes.value.data ?? []) as Task[]);
    }
    if (syncRes.status === 'fulfilled' && !syncRes.value.error && syncRes.value.data) {
      setPayload((syncRes.value.data.payload ?? null) as HomePayload | null);
      setSyncedAt(syncRes.value.data.updated_at ?? null);
    }
  }, [supabase, userId, today]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleTask = async (task: Task) => {
    const next = task.status === 'completed' ? 'pending' : 'completed';
    setTodayTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)));
    const { error } = await supabase.from('tasks').update({ status: next }).eq('id', task.id);
    if (error) void load();
  };

  const subscriptions = [...(payload?.subscriptions ?? [])].sort((a, b) =>
    a.expire.localeCompare(b.expire)
  );
  const papers = payload?.papers ?? [];
  const accounting = payload?.accounting;

  const sectionTitle = (title: string, hint?: string) => (
    <div className="mb-2 flex items-baseline justify-between px-0.5">
      <h2 className="text-xs font-bold tracking-widest text-[#3d6b42]">{title}</h2>
      {hint ? <span className="text-xs text-[#7a9a7d]">{hint}</span> : null}
    </div>
  );
  const card =
    'rounded-2xl border border-[#78aa78]/35 bg-white/70 p-3.5 shadow-[0_4px_14px_rgba(70,120,70,0.10)] backdrop-blur';

  return (
    <div className="mx-auto mb-10 max-w-3xl text-[#1d3320]">
      {/* 横幅 */}
      <div className="rounded-[18px] bg-gradient-to-br from-[#2e5e34]/90 to-[#588c54]/85 p-[18px] text-white shadow-[0_8px_24px_rgba(46,94,52,0.25)]">
        <p className="text-[10px] tracking-[3px] opacity-85">PERSONAL WORKSPACE</p>
        <h1 className="mt-1 text-[26px] font-bold leading-tight">Bloom Together</h1>
        <p className="text-xs opacity-90">Grow together, bloom together</p>
        <span className="mt-2.5 inline-block rounded-full border border-white/35 bg-white/20 px-2.5 py-0.5 text-[11px]">
          ● {syncLabel(syncedAt)}
        </span>
      </div>

      {/* 今日待办 */}
      <section className="mt-3.5">
        {sectionTitle('今日待办', `${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日`)}
        <div className={card}>
          {todayTasks.length === 0 ? (
            <p className="py-2 text-center text-sm text-[#93a894]">今天暂无待办</p>
          ) : (
            todayTasks.map((task) => {
              const done = task.status === 'completed';
              return (
                <div
                  key={task.id}
                  className="flex items-center gap-2.5 border-b border-dashed border-[#78aa78]/25 py-[7px] text-sm last:border-none"
                >
                  <button
                    type="button"
                    aria-label={done ? '标记未完成' : '标记完成'}
                    onClick={() => void toggleTask(task)}
                    className={`grid h-5 w-5 flex-none place-items-center rounded-[7px] border-2 text-[13px] text-white ${
                      done ? 'border-[#5a9367] bg-[#5a9367]' : 'border-[#7fb069] bg-white'
                    }`}
                  >
                    {done ? '✓' : ''}
                  </button>
                  <span className={`flex-1 ${done ? 'text-[#93a894] line-through' : ''}`}>
                    {task.title}
                    {task.start_time ? (
                      <span className="ml-2 text-xs text-[#7a9a7d]">{task.start_time.slice(0, 5)}</span>
                    ) : null}
                  </span>
                  {(task.tags ?? []).map((tag) => (
                    <span
                      key={tag}
                      className="flex-none rounded-full bg-[#e3f0dd] px-2 py-0.5 text-[10px] text-[#4a7a4e]"
                    >
                      {TASK_TAG_LABELS[tag as TaskTag] ?? tag}
                    </span>
                  ))}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* DDL */}
      {ddls.length > 0 && (
        <section className="mt-3.5">
          {sectionTitle('DDL', '与 Obsidian 双向同步')}
          <div className={card}>
            {ddls.map((ddl) => {
              const left = daysUntil(ddl.date, today);
              const hot = left !== null && left <= 3;
              return (
                <div
                  key={ddl.id}
                  className="flex items-center justify-between gap-2 border-b border-dashed border-[#78aa78]/25 py-2 text-sm last:border-none"
                >
                  <span>{ddl.title}</span>
                  <span
                    className={`flex-none rounded-[10px] px-2.5 py-0.5 text-xs font-extrabold ${
                      hot ? 'bg-[#fdeeda] text-[#b3541e]' : 'bg-[#e3f0dd] text-[#2e5e34]'
                    }`}
                  >
                    {left === null ? ddl.date : left <= 0 ? '今天' : left === 1 ? '明天' : `${left} 天`}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* AI 订阅 */}
      {subscriptions.length > 0 && (
        <section className="mt-3.5">
          {sectionTitle('AI 订阅列表', '按到期日排序')}
          <div className="space-y-2">
            {subscriptions.map((sub) => {
              const left = daysUntil(sub.expire, today);
              return (
                <div key={`${sub.name}-${sub.expire}`} className={`${card} flex items-center justify-between`}>
                  <div>
                    <p className="text-sm font-bold">{sub.name}</p>
                    {sub.note ? <p className="text-xs text-[#7a9a7d]">{sub.note}</p> : null}
                  </div>
                  <span
                    className={`flex-none rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      left !== null && left < 0
                        ? 'bg-[#fde8e8] text-[#b31e1e]'
                        : left !== null && left <= 7
                          ? 'bg-[#fdeeda] text-[#b3541e]'
                          : 'bg-[#fff3d6] text-[#9a6b12]'
                    }`}
                  >
                    {left === null ? sub.expire : left < 0 ? `已过期 ${-left} 天` : left === 0 ? '今天到期' : `${left} 天后到期`}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 论文工作台 */}
      {papers.length > 0 && (
        <section className="mt-3.5">
          {sectionTitle('论文工作台', '看板')}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {STAGES.map((stage) => {
              const inStage = papers.filter((p) => (p.status ?? '选题构思') === stage);
              return (
                <div
                  key={stage}
                  className="w-[118px] flex-none rounded-[14px] border border-[#78aa78]/30 bg-white/55 p-2.5"
                >
                  <h4 className="mb-[7px] text-xs font-bold text-[#3d6b42]">{stage}</h4>
                  {inStage.length === 0 ? (
                    <p className="py-2.5 text-center text-[11px] text-[#a9bfa9]">暂无</p>
                  ) : (
                    inStage.map((paper) => (
                      <div
                        key={paper.title}
                        className="mb-1.5 rounded-[10px] border border-[#dcebd6] bg-white p-2 text-xs leading-snug shadow-[0_2px_6px_rgba(70,120,70,0.08)] last:mb-0"
                      >
                        {paper.title}
                        {paper.category ? (
                          <span className="mt-0.5 block text-[#8aa58c]">{paper.category}</span>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 记账 */}
      {accounting && (
        <section className="mt-3.5">
          {sectionTitle('记账')}
          <div className={card}>
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { label: '总存款', value: accounting.total_deposit },
                { label: '本月支出', value: accounting.month_expense },
                { label: '今日支出', value: accounting.today_expense },
                { label: '本月结余', value: accounting.month_balance },
              ].map((item) => (
                <div key={item.label}>
                  <b className="block text-base text-[#2e5e34]">{money(item.value)}</b>
                  <span className="text-[11px] text-[#7a9a7d]">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
