'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { TASK_TAG_LABELS, type Task, type TaskTag } from '@/lib/types/task';

// 新主页板块（与 Obsidian Homepage 对应），全部可交互：
// 横幅 / 今日待办 / DDL / AI 订阅 / 论文工作台 / 记账
// 待办与 DDL 存 tasks 表；订阅/论文/记账存 home_sync.payload（网页修改带 web_edited_at）。

type Subscription = { name: string; note?: string; expire: string };
type Paper = { title: string; category?: string; status?: string };
type Account = { name: string; initial: number };
type Transaction = {
  date: string;
  type: '支出' | '收入';
  category: string;
  account: string;
  amount: number;
  note?: string;
};
type Accounting = {
  accounts?: Account[];
  transactions?: Transaction[];
  total_deposit?: number;
  month_expense?: number;
  today_expense?: number;
  month_balance?: number;
};
type HomePayload = {
  subscriptions?: Subscription[];
  papers?: Paper[];
  accounting?: Accounting;
  web_edited_at?: string;
  [key: string]: unknown;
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
  typeof v === 'number' && Number.isFinite(v)
    ? `¥${v.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`
    : '—';

export default function HomeSections({ userId }: { userId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [today] = useState(shanghaiToday);
  const [todayTasks, setTodayTasks] = useState<Task[]>([]);
  const [ddls, setDdls] = useState<Task[]>([]);
  const [payload, setPayload] = useState<HomePayload>({});
  const [syncedAt, setSyncedAt] = useState<string | null>(null);

  // 表单状态
  const [newTodo, setNewTodo] = useState('');
  const [newTodoTime, setNewTodoTime] = useState('');
  const [newDdl, setNewDdl] = useState('');
  const [newDdlDate, setNewDdlDate] = useState(today);
  const [subForm, setSubForm] = useState({ name: '', expire: '', note: '' });
  const [editingSub, setEditingSub] = useState<number | null>(null);
  const [paperForm, setPaperForm] = useState({ title: '', category: '', status: STAGES[0] });
  const [dragPaper, setDragPaper] = useState<number | null>(null);
  const [txForm, setTxForm] = useState({
    type: '支出' as '支出' | '收入',
    category: '',
    account: '',
    amount: '',
    note: '',
    date: today,
  });
  const [accountForm, setAccountForm] = useState({ name: '', initial: '' });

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
      setPayload((syncRes.value.data.payload ?? {}) as HomePayload);
      setSyncedAt(syncRes.value.data.updated_at ?? null);
    }
  }, [supabase, userId, today]);

  useEffect(() => {
    void load();
  }, [load]);

  const savePayload = async (next: HomePayload) => {
    const withStamp: HomePayload = { ...next, web_edited_at: new Date().toISOString() };
    setPayload(withStamp);
    const now = new Date().toISOString();
    const { error } = await supabase
      .from('home_sync')
      .upsert({ user_id: userId, payload: withStamp, updated_at: now }, { onConflict: 'user_id' });
    if (error) {
      alert(`保存失败：${error.message}`);
      void load();
      return false;
    }
    setSyncedAt(now);
    return true;
  };

  // ---- 今日待办 ----
  const toggleTask = async (task: Task, list: 'today' | 'ddl') => {
    const next = task.status === 'completed' ? 'pending' : 'completed';
    if (list === 'today') {
      setTodayTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)));
    } else {
      setDdls((prev) => prev.filter((t) => t.id !== task.id));
    }
    const { error } = await supabase.from('tasks').update({ status: next }).eq('id', task.id);
    if (error) {
      alert(`操作失败：${error.message}`);
      void load();
    }
  };

  const deleteTask = async (task: Task) => {
    setTodayTasks((prev) => prev.filter((t) => t.id !== task.id));
    setDdls((prev) => prev.filter((t) => t.id !== task.id));
    const { error } = await supabase.from('tasks').delete().eq('id', task.id);
    if (error) {
      alert(`删除失败：${error.message}`);
      void load();
    }
  };

  const addTodo = async () => {
    const title = newTodo.trim();
    if (!title) return;
    const { error } = await supabase.from('tasks').insert([
      {
        user_id: userId,
        title,
        date: today,
        start_time: newTodoTime || null,
        status: 'pending',
        priority: 'medium',
        tags: ['study'],
      },
    ]);
    if (error) {
      alert(`新建失败：${error.message}`);
      return;
    }
    setNewTodo('');
    setNewTodoTime('');
    void load();
  };

  const addDdl = async () => {
    const title = newDdl.trim();
    if (!title || !newDdlDate) return;
    const { error } = await supabase.from('tasks').insert([
      {
        user_id: userId,
        title,
        date: newDdlDate,
        status: 'pending',
        priority: 'high',
        tags: ['study'],
        description: 'Obsidian DDL 同步',
      },
    ]);
    if (error) {
      alert(`新建失败：${error.message}`);
      return;
    }
    setNewDdl('');
    void load();
  };

  // ---- AI 订阅 ----
  const subscriptions = payload.subscriptions ?? [];
  const sortedSubs = subscriptions
    .map((sub, index) => ({ sub, index }))
    .sort((a, b) => a.sub.expire.localeCompare(b.sub.expire));

  const saveSubscription = async () => {
    const name = subForm.name.trim();
    if (!name || !subForm.expire) {
      alert('请填订阅名称和到期日');
      return;
    }
    const item: Subscription = { name, expire: subForm.expire, note: subForm.note.trim() || undefined };
    const next =
      editingSub === null
        ? [...subscriptions, item]
        : subscriptions.map((s, i) => (i === editingSub ? item : s));
    if (await savePayload({ ...payload, subscriptions: next })) {
      setSubForm({ name: '', expire: '', note: '' });
      setEditingSub(null);
    }
  };

  const deleteSubscription = async (index: number) => {
    await savePayload({ ...payload, subscriptions: subscriptions.filter((_, i) => i !== index) });
    if (editingSub === index) {
      setEditingSub(null);
      setSubForm({ name: '', expire: '', note: '' });
    }
  };

  // ---- 论文 ----
  const papers = payload.papers ?? [];

  const movePaper = async (index: number, stage: string) => {
    await savePayload({
      ...payload,
      papers: papers.map((p, i) => (i === index ? { ...p, status: stage } : p)),
    });
  };

  const addPaper = async () => {
    const title = paperForm.title.trim();
    if (!title) return;
    const ok = await savePayload({
      ...payload,
      papers: [
        ...papers,
        { title, category: paperForm.category.trim() || undefined, status: paperForm.status },
      ],
    });
    if (ok) setPaperForm({ title: '', category: '', status: STAGES[0] });
  };

  const deletePaper = async (index: number) => {
    await savePayload({ ...payload, papers: papers.filter((_, i) => i !== index) });
  };

  // ---- 记账 ----
  const accounting: Accounting = payload.accounting ?? {};
  const accounts = accounting.accounts ?? [];
  const transactions = accounting.transactions ?? [];
  const hasLedger = accounts.length > 0 || transactions.length > 0;

  const accountBalance = (name: string) => {
    const initial = accounts.find((a) => a.name === name)?.initial ?? 0;
    return transactions
      .filter((t) => t.account === name)
      .reduce((sum, t) => sum + (t.type === '收入' ? t.amount : -t.amount), initial);
  };
  const month = today.slice(0, 7);
  const computed = hasLedger
    ? {
        total_deposit: accounts.reduce((s, a) => s + accountBalance(a.name), 0),
        month_expense: transactions
          .filter((t) => t.type === '支出' && t.date.startsWith(month))
          .reduce((s, t) => s + t.amount, 0),
        today_expense: transactions
          .filter((t) => t.type === '支出' && t.date === today)
          .reduce((s, t) => s + t.amount, 0),
        month_balance: transactions
          .filter((t) => t.date.startsWith(month))
          .reduce((s, t) => s + (t.type === '收入' ? t.amount : -t.amount), 0),
      }
    : {
        total_deposit: accounting.total_deposit,
        month_expense: accounting.month_expense,
        today_expense: accounting.today_expense,
        month_balance: accounting.month_balance,
      };

  const saveAccounting = async (next: Accounting) => {
    const accs = next.accounts ?? [];
    const txs = next.transactions ?? [];
    const bal = (name: string) =>
      txs
        .filter((t) => t.account === name)
        .reduce(
          (s, t) => s + (t.type === '收入' ? t.amount : -t.amount),
          accs.find((a) => a.name === name)?.initial ?? 0
        );
    return savePayload({
      ...payload,
      accounting: {
        ...next,
        total_deposit: accs.reduce((s, a) => s + bal(a.name), 0),
        month_expense: txs
          .filter((t) => t.type === '支出' && t.date.startsWith(month))
          .reduce((s, t) => s + t.amount, 0),
        today_expense: txs
          .filter((t) => t.type === '支出' && t.date === today)
          .reduce((s, t) => s + t.amount, 0),
        month_balance: txs
          .filter((t) => t.date.startsWith(month))
          .reduce((s, t) => s + (t.type === '收入' ? t.amount : -t.amount), 0),
      },
    });
  };

  const addTransaction = async () => {
    const amount = Number(txForm.amount);
    const account = txForm.account || accounts[0]?.name || '';
    if (!account) {
      alert('先新增一个账户');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      alert('请填金额');
      return;
    }
    const ok = await saveAccounting({
      accounts,
      transactions: [
        ...transactions,
        {
          date: txForm.date || today,
          type: txForm.type,
          category: txForm.category.trim() || '其他',
          account,
          amount,
          note: txForm.note.trim() || undefined,
        },
      ],
    });
    if (ok) setTxForm({ ...txForm, category: '', amount: '', note: '', date: today });
  };

  const deleteTransaction = async (index: number) => {
    await saveAccounting({ accounts, transactions: transactions.filter((_, i) => i !== index) });
  };

  const addAccount = async () => {
    const name = accountForm.name.trim();
    if (!name) return;
    if (accounts.some((a) => a.name === name)) {
      alert('已有同名账户');
      return;
    }
    const ok = await saveAccounting({
      accounts: [...accounts, { name, initial: Number(accountForm.initial) || 0 }],
      transactions,
    });
    if (ok) setAccountForm({ name: '', initial: '' });
  };

  // ---- 样式 ----
  const sectionTitle = (title: string, hint?: string) => (
    <div className="mb-2 flex items-baseline justify-between px-0.5">
      <h2 className="text-xs font-bold tracking-widest text-[#3d6b42]">{title}</h2>
      {hint ? <span className="text-xs text-[#7a9a7d]">{hint}</span> : null}
    </div>
  );
  const card =
    'rounded-2xl border border-[#78aa78]/35 bg-white/70 p-3.5 shadow-[0_4px_14px_rgba(70,120,70,0.10)] backdrop-blur';
  const input =
    'min-w-0 rounded-xl border border-[#78aa78]/40 bg-white/80 px-2.5 py-1.5 text-sm text-[#1d3320] outline-none focus:border-[#5a9367]';
  const addBtn =
    'flex-none rounded-xl bg-gradient-to-br from-[#2e5e34] to-[#5a9367] px-3 py-1.5 text-sm font-bold text-white';
  const delBtn = 'flex-none px-1 text-sm leading-none text-[#b3c4b3] hover:text-[#b31e1e]';
  const checkbox = (done: boolean) =>
    `grid h-5 w-5 flex-none place-items-center rounded-[7px] border-2 text-[13px] text-white ${
      done ? 'border-[#5a9367] bg-[#5a9367]' : 'border-[#7fb069] bg-white'
    }`;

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
                    onClick={() => void toggleTask(task, 'today')}
                    className={checkbox(done)}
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
                  <button type="button" aria-label="删除待办" onClick={() => void deleteTask(task)} className={delBtn}>
                    ✕
                  </button>
                </div>
              );
            })
          )}
          <div className="mt-2.5 flex gap-2">
            <input
              className={`${input} flex-1`}
              placeholder="新建待办…"
              value={newTodo}
              onChange={(e) => setNewTodo(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void addTodo()}
            />
            <input
              type="time"
              className={`${input} w-[104px] flex-none`}
              value={newTodoTime}
              onChange={(e) => setNewTodoTime(e.target.value)}
            />
            <button type="button" onClick={() => void addTodo()} className={addBtn}>
              添加
            </button>
          </div>
        </div>
      </section>

      {/* DDL */}
      <section className="mt-3.5">
        {sectionTitle('DDL', '与 Obsidian 双向同步')}
        <div className={card}>
          {ddls.length === 0 ? (
            <p className="py-2 text-center text-sm text-[#93a894]">暂无 DDL</p>
          ) : (
            ddls.map((ddl) => {
              const left = daysUntil(ddl.date, today);
              const hot = left !== null && left <= 3;
              return (
                <div
                  key={ddl.id}
                  className="flex items-center gap-2.5 border-b border-dashed border-[#78aa78]/25 py-2 text-sm last:border-none"
                >
                  <button
                    type="button"
                    aria-label="标记完成"
                    onClick={() => void toggleTask(ddl, 'ddl')}
                    className={checkbox(false)}
                  />
                  <span className="flex-1">
                    {ddl.title}
                    <span className="ml-2 text-xs text-[#7a9a7d]">{ddl.date}</span>
                  </span>
                  <span
                    className={`flex-none rounded-[10px] px-2.5 py-0.5 text-xs font-extrabold ${
                      hot ? 'bg-[#fdeeda] text-[#b3541e]' : 'bg-[#e3f0dd] text-[#2e5e34]'
                    }`}
                  >
                    {left === null ? ddl.date : left <= 0 ? '今天' : left === 1 ? '明天' : `${left} 天`}
                  </span>
                  <button type="button" aria-label="删除 DDL" onClick={() => void deleteTask(ddl)} className={delBtn}>
                    ✕
                  </button>
                </div>
              );
            })
          )}
          <div className="mt-2.5 flex gap-2">
            <input
              className={`${input} flex-1`}
              placeholder="新建 DDL…"
              value={newDdl}
              onChange={(e) => setNewDdl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void addDdl()}
            />
            <input
              type="date"
              className={`${input} w-[140px] flex-none`}
              value={newDdlDate}
              onChange={(e) => setNewDdlDate(e.target.value)}
            />
            <button type="button" onClick={() => void addDdl()} className={addBtn}>
              添加
            </button>
          </div>
        </div>
      </section>

      {/* AI 订阅 */}
      <section className="mt-3.5">
        {sectionTitle('AI 订阅列表', '按到期日排序 · 点卡片编辑')}
        <div className="space-y-2">
          {sortedSubs.length === 0 ? (
            <div className={card}>
              <p className="py-1 text-center text-sm text-[#93a894]">暂无订阅</p>
            </div>
          ) : (
            sortedSubs.map(({ sub, index }) => {
              const left = daysUntil(sub.expire, today);
              return (
                <div
                  key={`${sub.name}-${sub.expire}-${index}`}
                  className={`${card} flex cursor-pointer items-center justify-between gap-2`}
                  onClick={() => {
                    setEditingSub(index);
                    setSubForm({ name: sub.name, expire: sub.expire, note: sub.note ?? '' });
                  }}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold">{sub.name}</p>
                    <p className="text-xs text-[#7a9a7d]">
                      {sub.expire}
                      {sub.note ? ` · ${sub.note}` : ''}
                    </p>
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
                  <button
                    type="button"
                    aria-label="删除订阅"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteSubscription(index);
                    }}
                    className={delBtn}
                  >
                    ✕
                  </button>
                </div>
              );
            })
          )}
          <div className={card}>
            <div className="flex flex-wrap gap-2">
              <input
                className={`${input} min-w-[110px] flex-1`}
                placeholder="订阅名称"
                value={subForm.name}
                onChange={(e) => setSubForm({ ...subForm, name: e.target.value })}
              />
              <input
                type="date"
                className={`${input} w-[140px] flex-none`}
                value={subForm.expire}
                onChange={(e) => setSubForm({ ...subForm, expire: e.target.value })}
              />
              <input
                className={`${input} min-w-[110px] flex-1`}
                placeholder="备注（价格/周期）"
                value={subForm.note}
                onChange={(e) => setSubForm({ ...subForm, note: e.target.value })}
              />
              <button type="button" onClick={() => void saveSubscription()} className={addBtn}>
                {editingSub === null ? '添加' : '保存'}
              </button>
              {editingSub !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSub(null);
                    setSubForm({ name: '', expire: '', note: '' });
                  }}
                  className="flex-none rounded-xl border border-[#78aa78]/40 bg-white/80 px-3 py-1.5 text-sm text-[#3d6b42]"
                >
                  取消
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 论文工作台 */}
      <section className="mt-3.5">
        {sectionTitle('论文工作台', '拖拽或下拉改阶段')}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {STAGES.map((stage) => {
            const inStage = papers
              .map((paper, index) => ({ paper, index }))
              .filter(({ paper }) => (paper.status ?? '选题构思') === stage);
            return (
              <div
                key={stage}
                className="w-[132px] flex-none rounded-[14px] border border-[#78aa78]/30 bg-white/55 p-2.5"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragPaper !== null) void movePaper(dragPaper, stage);
                  setDragPaper(null);
                }}
              >
                <h4 className="mb-[7px] text-xs font-bold text-[#3d6b42]">{stage}</h4>
                {inStage.length === 0 ? (
                  <p className="py-2.5 text-center text-[11px] text-[#a9bfa9]">暂无</p>
                ) : (
                  inStage.map(({ paper, index }) => (
                    <div
                      key={`${paper.title}-${index}`}
                      draggable
                      onDragStart={() => setDragPaper(index)}
                      onDragEnd={() => setDragPaper(null)}
                      className="mb-1.5 cursor-grab rounded-[10px] border border-[#dcebd6] bg-white p-2 text-xs leading-snug shadow-[0_2px_6px_rgba(70,120,70,0.08)] last:mb-0"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="flex-1">{paper.title}</span>
                        <button
                          type="button"
                          aria-label="删除论文"
                          onClick={() => void deletePaper(index)}
                          className={delBtn}
                        >
                          ✕
                        </button>
                      </div>
                      {paper.category ? (
                        <span className="mt-0.5 block text-[#8aa58c]">{paper.category}</span>
                      ) : null}
                      <select
                        aria-label="论文阶段"
                        className="mt-1.5 w-full rounded-lg border border-[#78aa78]/40 bg-white/80 px-1.5 py-1 text-[11px] text-[#3d6b42] outline-none"
                        value={paper.status ?? '选题构思'}
                        onChange={(e) => void movePaper(index, e.target.value)}
                      >
                        {STAGES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
        <div className={`${card} mt-2`}>
          <div className="flex flex-wrap gap-2">
            <input
              className={`${input} min-w-[150px] flex-1`}
              placeholder="论文标题"
              value={paperForm.title}
              onChange={(e) => setPaperForm({ ...paperForm, title: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && void addPaper()}
            />
            <input
              className={`${input} w-[110px] flex-none`}
              placeholder="分类"
              value={paperForm.category}
              onChange={(e) => setPaperForm({ ...paperForm, category: e.target.value })}
            />
            <select
              aria-label="初始阶段"
              className={`${input} flex-none`}
              value={paperForm.status}
              onChange={(e) => setPaperForm({ ...paperForm, status: e.target.value })}
            >
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => void addPaper()} className={addBtn}>
              添加
            </button>
          </div>
        </div>
      </section>

      {/* 记账 */}
      <section className="mt-3.5">
        {sectionTitle('记账')}
        <div className={card}>
          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              { label: '总存款', value: computed.total_deposit },
              { label: '本月支出', value: computed.month_expense },
              { label: '今日支出', value: computed.today_expense },
              { label: '本月结余', value: computed.month_balance },
            ].map((item) => (
              <div key={item.label}>
                <b className="block text-base text-[#2e5e34]">{money(item.value)}</b>
                <span className="text-[11px] text-[#7a9a7d]">{item.label}</span>
              </div>
            ))}
          </div>

          {accounts.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {accounts.map((acc) => (
                <span
                  key={acc.name}
                  className="rounded-full bg-[#e3f0dd] px-2.5 py-1 text-xs text-[#2e5e34]"
                >
                  {acc.name} <b>{money(accountBalance(acc.name))}</b>
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 border-t border-dashed border-[#78aa78]/25 pt-3">
            <p className="mb-2 text-xs font-bold text-[#3d6b42]">记一笔</p>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="类型"
                className={`${input} flex-none`}
                value={txForm.type}
                onChange={(e) => setTxForm({ ...txForm, type: e.target.value as '支出' | '收入' })}
              >
                <option value="支出">支出</option>
                <option value="收入">收入</option>
              </select>
              <input
                className={`${input} w-[90px] flex-none`}
                placeholder="分类"
                value={txForm.category}
                onChange={(e) => setTxForm({ ...txForm, category: e.target.value })}
              />
              <select
                aria-label="账户"
                className={`${input} flex-none`}
                value={txForm.account || accounts[0]?.name || ''}
                onChange={(e) => setTxForm({ ...txForm, account: e.target.value })}
              >
                {accounts.length === 0 ? (
                  <option value="">无账户</option>
                ) : (
                  accounts.map((acc) => (
                    <option key={acc.name} value={acc.name}>
                      {acc.name}
                    </option>
                  ))
                )}
              </select>
              <input
                type="number"
                inputMode="decimal"
                className={`${input} w-[90px] flex-none`}
                placeholder="金额"
                value={txForm.amount}
                onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
              />
              <input
                type="date"
                className={`${input} w-[140px] flex-none`}
                value={txForm.date}
                onChange={(e) => setTxForm({ ...txForm, date: e.target.value })}
              />
              <input
                className={`${input} min-w-[100px] flex-1`}
                placeholder="备注"
                value={txForm.note}
                onChange={(e) => setTxForm({ ...txForm, note: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && void addTransaction()}
              />
              <button type="button" onClick={() => void addTransaction()} className={addBtn}>
                记账
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                className={`${input} min-w-[110px] flex-1`}
                placeholder="新增账户名称"
                value={accountForm.name}
                onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
              />
              <input
                type="number"
                inputMode="decimal"
                className={`${input} w-[110px] flex-none`}
                placeholder="初始余额"
                value={accountForm.initial}
                onChange={(e) => setAccountForm({ ...accountForm, initial: e.target.value })}
              />
              <button type="button" onClick={() => void addAccount()} className={addBtn}>
                加账户
              </button>
            </div>
          </div>

          {transactions.length > 0 && (
            <div className="mt-3 border-t border-dashed border-[#78aa78]/25 pt-2">
              <p className="mb-1 text-xs font-bold text-[#3d6b42]">最近流水</p>
              {transactions
                .map((tx, index) => ({ tx, index }))
                .slice(-10)
                .reverse()
                .map(({ tx, index }) => (
                  <div
                    key={`${tx.date}-${index}`}
                    className="flex items-center gap-2 border-b border-dashed border-[#78aa78]/25 py-[6px] text-sm last:border-none"
                  >
                    <span className="flex-none text-xs text-[#7a9a7d]">{tx.date.slice(5)}</span>
                    <span className="flex-1 truncate">
                      {tx.category}
                      {tx.note ? <span className="text-xs text-[#7a9a7d]"> · {tx.note}</span> : null}
                      <span className="text-xs text-[#7a9a7d]"> · {tx.account}</span>
                    </span>
                    <b className={`flex-none ${tx.type === '收入' ? 'text-[#2e5e34]' : 'text-[#b3541e]'}`}>
                      {tx.type === '收入' ? '+' : '-'}
                      {money(tx.amount)}
                    </b>
                    <button
                      type="button"
                      aria-label="删除流水"
                      onClick={() => void deleteTransaction(index)}
                      className={delBtn}
                    >
                      ✕
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
