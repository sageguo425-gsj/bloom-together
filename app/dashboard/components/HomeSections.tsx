'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { TASK_TAG_LABELS, type Task, type TaskTag } from '@/lib/types/task';
import TagPicker, { type TagHabit, type TagProject, type TagValue } from './TagPicker';
import { autoCheckinHabitToday } from '@/lib/services/habitAutoCheckin';

// 新主页板块（与 Obsidian Homepage 对应），全部可交互：
// 横幅 / 今日待办 / DDL / AI 订阅 / 论文工作台 / 记账
// 待办与 DDL 存 tasks 表；订阅/论文/记账存 home_sync.payload（网页修改带 web_edited_at）。

type Subscription = { name: string; note?: string; expire: string };
type Paper = { title: string; category?: string; status?: string; topic?: string; venue?: string; file_id?: string };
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
  if (!updatedAt) return '数据保存在云端';
  const mins = Math.max(0, Math.floor((Date.now() - Date.parse(updatedAt)) / 60000));
  if (mins < 1) return '已同步 · 刚刚';
  if (mins < 60) return `已同步 · ${mins}分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `已同步 · ${hours}小时前`;
  return `已同步 · ${Math.floor(hours / 24)}天前`;
};

const money = (v?: number) =>
  typeof v === 'number' && Number.isFinite(v)
    ? `¥${v.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`
    : '—';

// 本月分类支出树状图：柔和低饱和配色（背景 + 文字）
const TREEMAP_COLORS = [
  { bg: '#dcebd2', text: '#3d6b42' }, // 浅绿
  { bg: '#f7ecc8', text: '#8a6d1f' }, // 浅黄
  { bg: '#f9dde2', text: '#9c4a5a' }, // 浅粉
  { bg: '#d8e8f5', text: '#3f6485' }, // 浅蓝
  { bg: '#e6def2', text: '#5f5290' }, // 浅紫
  { bg: '#fde8d7', text: '#96603a' }, // 浅橙
  { bg: '#d5efe9', text: '#35705f' }, // 浅青
  { bg: '#ece7da', text: '#6d6450' }, // 米灰
];

type TreemapRect = { name: string; value: number; x: number; y: number; w: number; h: number };

// 简化 squarified treemap：输入按金额降序，输出百分比坐标（0-100）
function squarify(items: { name: string; value: number }[]): TreemapRect[] {
  const total = items.reduce((s, i) => s + i.value, 0);
  if (total <= 0) return [];
  const rects: TreemapRect[] = [];
  let x = 0;
  let y = 0;
  let w = 100;
  let h = 100;
  let rest = items.map((i) => ({ ...i, area: (i.value / total) * 10000 }));
  const worst = (row: typeof rest, side: number) => {
    const sum = row.reduce((s, r) => s + r.area, 0);
    if (sum === 0 || side === 0) return Infinity;
    const max = Math.max(...row.map((r) => r.area));
    const min = Math.min(...row.map((r) => r.area));
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  while (rest.length > 0) {
    const side = Math.min(w, h);
    let row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) {
      row = [...row, rest[i]];
      i += 1;
    }
    const rowArea = row.reduce((s, r) => s + r.area, 0);
    if (w >= h) {
      const rowW = rowArea / h;
      let cy = y;
      for (const r of row) {
        const rh = r.area / rowW;
        rects.push({ name: r.name, value: r.value, x, y: cy, w: rowW, h: rh });
        cy += rh;
      }
      x += rowW;
      w -= rowW;
    } else {
      const rowH = rowArea / w;
      let cx = x;
      for (const r of row) {
        const rw = r.area / rowH;
        rects.push({ name: r.name, value: r.value, x: cx, y, w: rw, h: rowH });
        cx += rw;
      }
      y += rowH;
      h -= rowH;
    }
    rest = rest.slice(row.length);
  }
  return rects;
}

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
  const [editingPaper, setEditingPaper] = useState<{
    index: number;
    title: string;
    category: string;
    status: string;
    topic: string;
    venue: string;
  } | null>(null);
  const [txForm, setTxForm] = useState({
    type: '支出' as '支出' | '收入',
    category: '',
    account: '',
    amount: '',
    note: '',
    date: today,
  });
  const [accountForm, setAccountForm] = useState({ name: '', initial: '' });
  const [createModal, setCreateModal] = useState<'todo' | 'ddl' | 'sub' | 'paper' | 'accounting' | null>(null);
  const [tagProjects, setTagProjects] = useState<TagProject[]>([]);
  const [tagHabits, setTagHabits] = useState<TagHabit[]>([]);
  const [todoTag, setTodoTag] = useState<TagValue>({ projectId: null, habitId: null });
  const [ddlTag, setDdlTag] = useState<TagValue>({ projectId: null, habitId: null });
  const [editingTask, setEditingTask] = useState<{ id: string; kind: 'todo' | 'ddl' } | null>(null);
  const [accountingTab, setAccountingTab] = useState<'tx' | 'account'>('tx');

  const load = useCallback(async () => {
    const [todayRes, ddlRes, syncRes, projectRes, habitRes] = await Promise.allSettled([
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
      supabase
        .from('projects')
        .select('id, title, is_pinned')
        .eq('user_id', userId)
        .in('status', ['pending', 'in_progress'])
        .order('title'),
      supabase
        .from('habits')
        .select('id, name, icon')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('name'),
    ]);
    if (todayRes.status === 'fulfilled' && !todayRes.value.error) {
      setTodayTasks((todayRes.value.data ?? []) as Task[]);
    }
    if (ddlRes.status === 'fulfilled' && !ddlRes.value.error) {
      setDdls((ddlRes.value.data ?? []) as Task[]);
    }
    if (projectRes.status === 'fulfilled' && !projectRes.value.error) {
      setTagProjects((projectRes.value.data ?? []) as TagProject[]);
    }
    if (habitRes.status === 'fulfilled' && !habitRes.value.error) {
      setTagHabits((habitRes.value.data ?? []) as TagHabit[]);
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
      // 本地回滚，不等 refetch
      if (list === 'today') {
        setTodayTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
      } else {
        setDdls((prev) => [...prev, task].sort((a, b) => a.date.localeCompare(b.date)));
      }
      alert(`操作失败：${error.message}`);
      return;
    }
    // 带习惯标签的待办完成 → 自动打卡（取消完成不撤销打卡），后台跑不阻塞
    if (next === 'completed' && task.habit_id) {
      void autoCheckinHabitToday(supabase, userId, task.habit_id).catch((checkinError) => {
        alert(
          `待办已完成，但自动打卡失败：${
            checkinError instanceof Error ? checkinError.message : '未知错误'
          }`
        );
      });
    }
  };

  const deleteTask = async (task: Task) => {
    const prevToday = todayTasks;
    const prevDdls = ddls;
    setTodayTasks((prev) => prev.filter((t) => t.id !== task.id));
    setDdls((prev) => prev.filter((t) => t.id !== task.id));
    const { error } = await supabase.from('tasks').delete().eq('id', task.id);
    if (error) {
      setTodayTasks(prevToday);
      setDdls(prevDdls);
      alert(`删除失败：${error.message}`);
    }
  };

  const openEditTodo = (task: Task) => {
    setEditingTask({ id: task.id, kind: 'todo' });
    setNewTodo(task.title);
    setNewTodoTime(task.start_time ? task.start_time.slice(0, 5) : '');
    setTodoTag({ projectId: task.project_id ?? null, habitId: task.habit_id ?? null });
    setCreateModal('todo');
  };

  const openEditDdl = (task: Task) => {
    setEditingTask({ id: task.id, kind: 'ddl' });
    setNewDdl(task.title);
    setNewDdlDate(task.date);
    setDdlTag({ projectId: task.project_id ?? null, habitId: task.habit_id ?? null });
    setCreateModal('ddl');
  };

  const addTodo = async () => {
    const title = newTodo.trim();
    if (!title) return;
    const startTime = newTodoTime || null;
    const tag = todoTag;
    // 先关弹窗、清表单，界面立刻响应
    setNewTodo('');
    setNewTodoTime('');
    setTodoTag({ projectId: null, habitId: null });
    setCreateModal(null);
    if (editingTask?.kind === 'todo') {
      const editId = editingTask.id;
      setEditingTask(null);
      const prev = todayTasks;
      setTodayTasks((list) =>
        list.map((t) =>
          t.id === editId
            ? { ...t, title, start_time: startTime ?? undefined, project_id: tag.projectId ?? undefined, habit_id: tag.habitId ?? undefined }
            : t
        )
      );
      const { error } = await supabase
        .from('tasks')
        .update({ title, start_time: startTime, project_id: tag.projectId, habit_id: tag.habitId })
        .eq('id', editId);
      if (error) {
        setTodayTasks(prev);
        alert(`保存失败：${error.message}`);
      }
      return;
    }
    // 新建：临时 id 先插入，成功换真实行，失败移除
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const tempTask = {
      id: tempId,
      user_id: userId,
      title,
      date: today,
      start_time: startTime ?? undefined,
      status: 'pending',
      priority: 'medium',
      tags: [],
      project_id: tag.projectId ?? undefined,
      habit_id: tag.habitId ?? undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as Task;
    setTodayTasks((list) => [...list, tempTask]);
    const { data, error } = await supabase
      .from('tasks')
      .insert([
        {
          user_id: userId,
          title,
          date: today,
          start_time: startTime,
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
      setTodayTasks((list) => list.filter((t) => t.id !== tempId));
      alert(`新建失败：${error.message}`);
      return;
    }
    if (data) {
      setTodayTasks((list) => list.map((t) => (t.id === tempId ? (data as Task) : t)));
    }
  };

  const addDdl = async () => {
    const title = newDdl.trim();
    if (!title || !newDdlDate) return;
    const date = newDdlDate;
    const tag = ddlTag;
    setNewDdl('');
    setDdlTag({ projectId: null, habitId: null });
    setCreateModal(null);
    if (editingTask?.kind === 'ddl') {
      const editId = editingTask.id;
      setEditingTask(null);
      const prev = ddls;
      setDdls((list) =>
        list
          .map((t) =>
            t.id === editId
              ? { ...t, title, date, project_id: tag.projectId ?? undefined, habit_id: tag.habitId ?? undefined }
              : t
          )
          .filter((t) => t.date >= today)
          .sort((a, b) => a.date.localeCompare(b.date))
      );
      const { error } = await supabase
        .from('tasks')
        .update({
          title,
          date,
          description: 'Obsidian DDL 同步',
          project_id: tag.projectId,
          habit_id: tag.habitId,
        })
        .eq('id', editId);
      if (error) {
        setDdls(prev);
        alert(`保存失败：${error.message}`);
      }
      return;
    }
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const tempTask = {
      id: tempId,
      user_id: userId,
      title,
      date,
      status: 'pending',
      priority: 'high',
      tags: [],
      description: 'Obsidian DDL 同步',
      project_id: tag.projectId ?? undefined,
      habit_id: tag.habitId ?? undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as Task;
    if (date >= today) {
      setDdls((list) => [...list, tempTask].sort((a, b) => a.date.localeCompare(b.date)));
    }
    const { data, error } = await supabase
      .from('tasks')
      .insert([
        {
          user_id: userId,
          title,
          date,
          status: 'pending',
          priority: 'high',
          tags: [],
          description: 'Obsidian DDL 同步',
          project_id: tag.projectId,
          habit_id: tag.habitId,
        },
      ])
      .select()
      .single();
    if (error) {
      setDdls((list) => list.filter((t) => t.id !== tempId));
      alert(`新建失败：${error.message}`);
      return;
    }
    if (data) {
      setDdls((list) => list.map((t) => (t.id === tempId ? (data as Task) : t)));
    }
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
      setCreateModal(null);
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
    if (ok) { setPaperForm({ title: '', category: '', status: STAGES[0] }); setCreateModal(null); }
  };

  const deletePaper = async (index: number) => {
    await savePayload({ ...payload, papers: papers.filter((_, i) => i !== index) });
  };

  const openPaperEditor = (index: number) => {
    const paper = papers[index];
    if (!paper) return;
    setEditingPaper({
      index,
      title: paper.title,
      category: paper.category ?? '',
      status: paper.status ?? '选题构思',
      topic: paper.topic ?? '',
      venue: paper.venue ?? '',
    });
  };

  const savePaperEditor = async () => {
    if (!editingPaper) return;
    const title = editingPaper.title.trim();
    if (!title) {
      alert('论文标题不能为空');
      return;
    }
    const ok = await savePayload({
      ...payload,
      papers: papers.map((paper, i) =>
        i === editingPaper.index
          ? {
              ...paper,
              title,
              category: editingPaper.category.trim() || undefined,
              status: editingPaper.status,
              topic: editingPaper.topic.trim() || undefined,
              venue: editingPaper.venue.trim() || undefined,
            }
          : paper
      ),
    });
    if (ok) setEditingPaper(null);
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

  // 本月分类支出（树状图数据）
  const categoryExpense = (() => {
    const map = new Map<string, number>();
    for (const t of transactions) {
      if (t.type === '支出' && t.date.startsWith(month)) {
        const name = t.category?.trim() || '未分类';
        map.set(name, (map.get(name) ?? 0) + t.amount);
      }
    }
    return [...map.entries()]
      .map(([name, value]) => ({ name, value }))
      .filter((i) => i.value > 0)
      .sort((a, b) => b.value - a.value);
  })();
  const treemapRects = squarify(categoryExpense);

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
    if (ok) { setTxForm({ ...txForm, category: '', amount: '', note: '', date: today }); setCreateModal(null); }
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
    if (ok) { setAccountForm({ name: '', initial: '' }); setCreateModal(null); }
  };

  // ---- 样式 ----
  const sectionTitle = (title: string, hint?: string, onAdd?: () => void) => (
    <div className="mb-2 flex items-center justify-between px-0.5">
      <h2 className="flex items-center gap-2 text-[17px] font-extrabold tracking-wide text-[#2e5e34]">
        <span className="h-[18px] w-[4px] flex-none rounded-full bg-gradient-to-b from-[#2e5e34] to-[#7fb069]" />
        {title}
      </h2>
      <span className="flex items-center gap-2">
        {hint ? <span className="text-xs text-[#7a9a7d]">{hint}</span> : null}
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="flex-none rounded-full bg-gradient-to-br from-[#2e5e34] to-[#5a9367] px-2.5 py-0.5 text-[11px] font-bold text-white"
          >
            +
          </button>
        )}
      </span>
    </div>
  );
  const card =
    'rounded-2xl border border-[#78aa78]/35 bg-white/70 p-3.5 shadow-[0_4px_14px_rgba(70,120,70,0.10)] backdrop-blur';
  const input =
    'min-w-0 rounded-xl border border-[#78aa78]/40 bg-white/80 px-2.5 py-1.5 text-sm text-[#1d3320] outline-none focus:border-[#5a9367]';
  const addBtn =
    'flex-none rounded-xl bg-gradient-to-br from-[#2e5e34] to-[#5a9367] px-3 py-1.5 text-sm font-bold text-white';
  const delBtn = 'flex-none px-1 text-sm leading-none text-[#b3c4b3] hover:text-[#b31e1e]';
  const checkboxBtn = 'relative z-10 grid h-8 w-[26px] flex-none place-items-center';
  const checkboxCircle = (done: boolean) =>
    `grid h-[14px] w-[14px] place-items-center rounded-full border-2 text-[9px] leading-none text-white ${
      done ? 'border-[#2e5e34] bg-[#2e5e34]' : 'border-[#5a9367] bg-white'
    }`;

  return (
    <div className="mx-auto mb-10 max-w-3xl text-[#1d3320] lg:mb-0 lg:grid lg:max-w-none lg:grid-cols-12 lg:items-stretch lg:gap-4">
      {/* 横幅 */}
      <div className="rounded-[18px] lg:order-1 lg:col-span-12 bg-gradient-to-br from-[#2e5e34]/90 to-[#588c54]/85 p-[18px] text-white shadow-[0_8px_24px_rgba(46,94,52,0.25)]">
        <p className="text-[10px] tracking-[3px] opacity-85">PERSONAL WORKSPACE</p>
        <h1 className="mt-1 text-[26px] font-bold leading-tight">Bloom Together</h1>
        <p className="text-xs opacity-90">Grow together, bloom together</p>
        {papers.some((paper) => paper.file_id) && (
          <span className="mt-2.5 inline-block rounded-full border border-white/35 bg-white/20 px-2.5 py-0.5 text-[11px]">
            ● {syncLabel(syncedAt)}
          </span>
        )}
      </div>

      {/* 今日待办 */}
      <section className="mt-3.5 min-w-0 lg:order-3 lg:col-span-6 lg:mt-0 lg:flex lg:flex-col">
        {sectionTitle('今日待办', `${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日`, () => { setEditingTask(null); setNewTodo(''); setNewTodoTime(''); setTodoTag({ projectId: null, habitId: null }); setCreateModal('todo'); })}
        <div className={`${card} lg:flex-1`}>
          {todayTasks.length === 0 ? (
            <p className="py-2 text-center text-sm text-[#93a894]">今天暂无待办</p>
          ) : (
            todayTasks.map((task) => {
              const done = task.status === 'completed';
              return (
                <div
                  key={task.id}
                  onClick={() => openEditTodo(task)}
                  className="flex cursor-pointer items-center gap-2 border-b border-dashed border-[#78aa78]/25 py-2 text-sm last:border-none"
                >
                  <button
                    type="button"
                    aria-label={done ? '标记未完成' : '标记完成'}
                    onClick={(e) => { e.stopPropagation(); void toggleTask(task, 'today'); }}
                    className={checkboxBtn}
                  >
                    <span className={checkboxCircle(done)}>{done ? '✓' : ''}</span>
                  </button>
                  <span className={`min-w-0 flex-1 truncate ${done ? 'text-[#93a894] line-through' : ''}`}>
                    {task.title}
                    {task.start_time ? (
                      <span className="ml-2 text-xs text-[#7a9a7d]">{task.start_time.slice(0, 5)}</span>
                    ) : null}
                  </span>
                  {task.project_id != null &&
                    (() => {
                      const proj = tagProjects.find((p) => p.id === task.project_id);
                      return proj ? (
                        <span className="flex-none rounded-full bg-[#e3f0dd] px-2 py-0.5 text-[11px] font-bold text-[#2e5e34]">
                          {proj.is_pinned ? '📌 ' : ''}
                          {proj.title}
                        </span>
                      ) : null;
                    })()}
                  {task.habit_id &&
                    (() => {
                      const habit = tagHabits.find((h) => h.id === task.habit_id);
                      return habit ? (
                        <span className="flex-none rounded-full bg-[#fff3d6] px-2 py-0.5 text-[11px] font-bold text-[#9a6b12]">
                          {habit.icon} {habit.name}
                        </span>
                      ) : null;
                    })()}
                  {(task.tags ?? []).filter((tag) => tag !== 'study').map((tag) => (
                    <span
                      key={tag}
                      className="flex-none rounded-full bg-[#e3f0dd] px-2 py-0.5 text-[10px] text-[#4a7a4e]"
                    >
                      {TASK_TAG_LABELS[tag as TaskTag] ?? tag}
                    </span>
                  ))}
                  <button type="button" aria-label="删除待办" onClick={(e) => { e.stopPropagation(); void deleteTask(task); }} className={delBtn}>
                    ✕
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* DDL */}
      <section className="mt-3.5 min-w-0 lg:order-4 lg:col-span-6 lg:mt-0 lg:flex lg:flex-col">
        {sectionTitle('DDL', '按日期排序', () => { setEditingTask(null); setNewDdl(''); setNewDdlDate(today); setDdlTag({ projectId: null, habitId: null }); setCreateModal('ddl'); })}
        <div className={`${card} lg:flex-1`}>
          {ddls.length === 0 ? (
            <p className="py-2 text-center text-sm text-[#93a894]">暂无 DDL</p>
          ) : (
            ddls.map((ddl) => {
              const left = daysUntil(ddl.date, today);
              const hot = left !== null && left <= 3;
              return (
                <div
                  key={ddl.id}
                  onClick={() => openEditDdl(ddl)}
                  className="flex cursor-pointer items-center gap-2 border-b border-dashed border-[#78aa78]/25 py-2 text-sm last:border-none"
                >
                  <button
                    type="button"
                    aria-label="标记完成"
                    onClick={(e) => { e.stopPropagation(); void toggleTask(ddl, 'ddl'); }}
                    className={checkboxBtn}
                  >
                    <span className={checkboxCircle(false)} />
                  </button>
                  <span className="min-w-0 flex-1 truncate">
                    {ddl.title}
                    <span className="ml-2 text-xs text-[#7a9a7d]">{ddl.date}</span>
                  </span>
                  {ddl.project_id != null &&
                    (() => {
                      const proj = tagProjects.find((p) => p.id === ddl.project_id);
                      return proj ? (
                        <span className="flex-none rounded-full bg-[#e3f0dd] px-2 py-0.5 text-[11px] font-bold text-[#2e5e34]">
                          {proj.is_pinned ? '📌 ' : ''}
                          {proj.title}
                        </span>
                      ) : null;
                    })()}
                  {ddl.habit_id &&
                    (() => {
                      const habit = tagHabits.find((h) => h.id === ddl.habit_id);
                      return habit ? (
                        <span className="flex-none rounded-full bg-[#fff3d6] px-2 py-0.5 text-[11px] font-bold text-[#9a6b12]">
                          {habit.icon} {habit.name}
                        </span>
                      ) : null;
                    })()}
                  <span
                    className={`flex-none rounded-[10px] px-2.5 py-0.5 text-xs font-extrabold ${
                      hot ? 'bg-[#fdeeda] text-[#b3541e]' : 'bg-[#e3f0dd] text-[#2e5e34]'
                    }`}
                  >
                    {left === null ? ddl.date : left <= 0 ? '今天' : left === 1 ? '明天' : `${left} 天`}
                  </span>
                  <button type="button" aria-label="删除 DDL" onClick={(e) => { e.stopPropagation(); void deleteTask(ddl); }} className={delBtn}>
                    ✕
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* AI 订阅 */}
      <section className="mt-3.5 min-w-0 lg:order-2 lg:col-span-12 lg:mt-0">
        {sectionTitle('AI 订阅列表', '点卡片编辑', () => { setEditingSub(null); setSubForm({ name: '', expire: '', note: '' }); setCreateModal('sub'); })}
        <div className="space-y-2 lg:grid lg:grid-cols-3 lg:gap-3 lg:space-y-0">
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
                    setCreateModal('sub');
                  }}
                >
                  <div className="min-w-0 flex-1 text-left">
                    <p className="text-sm font-bold">{sub.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#7a9a7d]">
                      <span>
                        {sub.expire}
                        {sub.note ? ` · ${sub.note}` : ''}
                      </span>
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
        </div>
      </section>

      {/* 论文工作台 */}
      <section className="mt-3.5 min-w-0 lg:order-5 lg:col-span-7 lg:mt-0 lg:flex lg:flex-col">
        {sectionTitle('论文工作台', '拖拽或下拉改阶段', () => setCreateModal('paper'))}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex-1 lg:grid-rows-2">
          {STAGES.map((stage) => {
            const inStage = papers
              .map((paper, index) => ({ paper, index }))
              .filter(({ paper }) => (paper.status ?? '选题构思') === stage);
            return (
              <div
                key={stage}
                className="min-w-0 rounded-[14px] border border-[#78aa78]/30 bg-white/55 p-2.5"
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
                      onClick={() => openPaperEditor(index)}
                      className="mb-1.5 cursor-pointer rounded-[10px] border border-[#dcebd6] bg-white p-2 text-xs leading-snug shadow-[0_2px_6px_rgba(70,120,70,0.08)] last:mb-0"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="flex-1">{paper.title}</span>
                        <button
                          type="button"
                          aria-label="删除论文"
                          onClick={(e) => {
                            e.stopPropagation();
                            void deletePaper(index);
                          }}
                          className={delBtn}
                        >
                          ✕
                        </button>
                      </div>
                      {paper.category ? (
                        <span className="mt-0.5 block text-[#8aa58c]">{paper.category}</span>
                      ) : null}
                      {paper.topic ? (
                        <span className="mt-0.5 block text-[#8aa58c]">主题：{paper.topic}</span>
                      ) : null}
                      {paper.venue ? (
                        <span className="mt-0.5 block text-[#8aa58c]">投稿：{paper.venue}</span>
                      ) : null}
                      <select
                        aria-label="论文阶段"
                        draggable={false}
                        className="mt-1.5 w-full rounded-lg border border-[#78aa78]/40 bg-white/80 px-1.5 py-1 text-[11px] text-[#3d6b42] outline-none"
                        value={paper.status ?? '选题构思'}
                        onClick={(e) => e.stopPropagation()}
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
      </section>

      {/* 记账 */}
      <section className="mt-3.5 min-w-0 lg:order-6 lg:col-span-5 lg:mt-0 lg:flex lg:flex-col">
        {sectionTitle('记账', undefined, () => { setAccountingTab('tx'); setCreateModal('accounting'); })}
        <div className={`${card} lg:flex-1`}>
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

          {/* 本月分类支出树状图 */}
          <div className="mt-3">
            <p className="mb-2 text-xs font-bold text-[#3d6b42]">本月分类支出</p>
            {treemapRects.length === 0 ? (
              <p className="py-2 text-center text-sm text-[#93a894]">本月暂无支出</p>
            ) : (
              <div className="relative h-[150px] w-full overflow-hidden rounded-xl">
                {treemapRects.map((r, idx) => {
                  const color = TREEMAP_COLORS[idx % TREEMAP_COLORS.length];
                  const showName = r.w >= 14 && r.h >= 16;
                  const showValue = r.w >= 10 && r.h >= 12;
                  return (
                    <div
                      key={r.name}
                      title={`${r.name} ${money(r.value)}`}
                      className="absolute flex flex-col items-center justify-center overflow-hidden border border-white/70 px-1 text-center"
                      style={{
                        left: `${r.x}%`,
                        top: `${r.y}%`,
                        width: `${r.w}%`,
                        height: `${r.h}%`,
                        backgroundColor: color.bg,
                        color: color.text,
                      }}
                    >
                      {showName && (
                        <span className="max-w-full truncate text-xs font-bold leading-tight">
                          {r.name}
                        </span>
                      )}
                      {showValue && (
                        <span className="max-w-full truncate text-[11px] leading-tight">
                          {money(r.value)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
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

      {/* 新建弹窗（底部抽屉） */}
      {createModal && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/30 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => { setCreateModal(null); setEditingTask(null); }}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto rounded-t-[22px] border border-[#78aa78]/35 bg-[#f7fbf4] px-5 pt-5 shadow-[0_12px_36px_rgba(46,94,52,0.25)] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#cfe3c8] sm:hidden" />
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#2e5e34]">
                {createModal === 'todo'
                  ? editingTask?.kind === 'todo'
                    ? '编辑待办'
                    : '新建待办'
                  : createModal === 'ddl'
                    ? editingTask?.kind === 'ddl'
                      ? '编辑 DDL'
                      : '新建 DDL'
                    : createModal === 'sub'
                      ? editingSub === null
                        ? '新建订阅'
                        : '编辑订阅'
                      : createModal === 'paper'
                        ? '新建论文'
                        : '记账'}
              </h3>
              <button type="button" aria-label="关闭" onClick={() => { setCreateModal(null); setEditingTask(null); }} className={delBtn}>
                ✕
              </button>
            </div>

            {createModal === 'todo' && (
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">待办内容</span>
                  <input
                    autoFocus
                    className={`${input} w-full`}
                    placeholder="新建待办…"
                    value={newTodo}
                    onChange={(e) => setNewTodo(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void addTodo()}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">时间（可选）</span>
                  <input type="time" className={`${input} w-full`} value={newTodoTime} onChange={(e) => setNewTodoTime(e.target.value)} />
                </label>
                <TagPicker projects={tagProjects} habits={tagHabits} value={todoTag} onChange={setTodoTag} />
                <div className="sticky bottom-0 z-10 -mx-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  <button type="button" onClick={() => void addTodo()} className={`${addBtn} w-full rounded-full py-2.5`}>
                    {editingTask?.kind === 'todo' ? '保存' : '创建待办'}
                  </button>
                </div>
              </div>
            )}

            {createModal === 'ddl' && (
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">DDL 内容</span>
                  <input
                    autoFocus
                    className={`${input} w-full`}
                    placeholder="新建 DDL…"
                    value={newDdl}
                    onChange={(e) => setNewDdl(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void addDdl()}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">截止日期</span>
                  <input type="date" className={`${input} w-full`} value={newDdlDate} onChange={(e) => setNewDdlDate(e.target.value)} />
                </label>
                <TagPicker projects={tagProjects} habits={tagHabits} value={ddlTag} onChange={setDdlTag} />
                <div className="sticky bottom-0 z-10 -mx-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  <button type="button" onClick={() => void addDdl()} className={`${addBtn} w-full rounded-full py-2.5`}>
                    {editingTask?.kind === 'ddl' ? '保存' : '创建 DDL'}
                  </button>
                </div>
              </div>
            )}

            {createModal === 'sub' && (
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">订阅名称</span>
                  <input autoFocus className={`${input} w-full`} placeholder="如 Google AI Pro" value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">到期日</span>
                  <input type="date" className={`${input} w-full`} value={subForm.expire} onChange={(e) => setSubForm({ ...subForm, expire: e.target.value })} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">备注（价格/周期）</span>
                  <input className={`${input} w-full`} placeholder="如 月付 720 日元" value={subForm.note} onChange={(e) => setSubForm({ ...subForm, note: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void saveSubscription()} />
                </label>
                <div className="sticky bottom-0 z-10 -mx-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  <button type="button" onClick={() => void saveSubscription()} className={`${addBtn} w-full rounded-full py-2.5`}>
                    {editingSub === null ? '创建订阅' : '保存'}
                  </button>
                </div>
              </div>
            )}

            {createModal === 'paper' && (
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">论文标题</span>
                  <input autoFocus className={`${input} w-full`} placeholder="论文标题" value={paperForm.title} onChange={(e) => setPaperForm({ ...paperForm, title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void addPaper()} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">分类</span>
                  <input className={`${input} w-full`} placeholder="如 硕士学位论文" value={paperForm.category} onChange={(e) => setPaperForm({ ...paperForm, category: e.target.value })} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#3d6b42]">初始阶段</span>
                  <select aria-label="初始阶段" className={`${input} w-full`} value={paperForm.status} onChange={(e) => setPaperForm({ ...paperForm, status: e.target.value })}>
                    {STAGES.map((stage) => (
                      <option key={stage} value={stage}>{stage}</option>
                    ))}
                  </select>
                </label>
                <div className="sticky bottom-0 z-10 -mx-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                  <button type="button" onClick={() => void addPaper()} className={`${addBtn} w-full rounded-full py-2.5`}>
                    创建论文
                  </button>
                </div>
              </div>
            )}

            {createModal === 'accounting' && (
              <div>
                <div className="mb-3 flex gap-2">
                  {(['tx', 'account'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setAccountingTab(tab)}
                      className={`rounded-full px-3.5 py-1 text-[13px] ${accountingTab === tab ? 'bg-[#2e5e34] font-bold text-white' : 'border border-[#78aa78]/45 bg-white text-[#3d6b42]'}`}
                    >
                      {tab === 'tx' ? '记一笔' : '新增账户'}
                    </button>
                  ))}
                </div>
                {accountingTab === 'tx' ? (
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      <select aria-label="类型" className={`${input} flex-none`} value={txForm.type} onChange={(e) => setTxForm({ ...txForm, type: e.target.value as '支出' | '收入' })}>
                        <option value="支出">支出</option>
                        <option value="收入">收入</option>
                      </select>
                      <input className={`${input} flex-1`} placeholder="分类" value={txForm.category} onChange={(e) => setTxForm({ ...txForm, category: e.target.value })} />
                      <select aria-label="账户" className={`${input} flex-none`} value={txForm.account || accounts[0]?.name || ''} onChange={(e) => setTxForm({ ...txForm, account: e.target.value })}>
                        {accounts.length === 0 ? (
                          <option value="">无账户</option>
                        ) : (
                          accounts.map((acc) => (
                            <option key={acc.name} value={acc.name}>{acc.name}</option>
                          ))
                        )}
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <input type="number" inputMode="decimal" className={`${input} flex-1`} placeholder="金额" value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} />
                      <input type="date" className={`${input} w-[150px] flex-none`} value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} />
                    </div>
                    <input className={`${input} w-full`} placeholder="备注" value={txForm.note} onChange={(e) => setTxForm({ ...txForm, note: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void addTransaction()} />
                    <div className="sticky bottom-0 z-10 -mx-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                      <button type="button" onClick={() => void addTransaction()} className={`${addBtn} w-full rounded-full py-2.5`}>
                        记账
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-[#3d6b42]">账户名称</span>
                      <input autoFocus className={`${input} w-full`} placeholder="如 微信 / 招商银行" value={accountForm.name} onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-[#3d6b42]">初始余额</span>
                      <input type="number" inputMode="decimal" className={`${input} w-full`} placeholder="0" value={accountForm.initial} onChange={(e) => setAccountForm({ ...accountForm, initial: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void addAccount()} />
                    </label>
                    <div className="sticky bottom-0 z-10 -mx-5 border-t border-[#78aa78]/25 bg-[#f7fbf4] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                      <button type="button" onClick={() => void addAccount()} className={`${addBtn} w-full rounded-full py-2.5`}>
                        加账户
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 论文详情编辑弹窗 */}
      {editingPaper && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/30 p-4 backdrop-blur-sm"
          onClick={() => setEditingPaper(null)}
        >
          <div
            className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#78aa78]/35 bg-white/90 px-5 pt-5 shadow-[0_12px_36px_rgba(46,94,52,0.25)] backdrop-blur"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#2e5e34]">编辑论文</h3>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => setEditingPaper(null)}
                className={delBtn}
              >
                ✕
              </button>
            </div>
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#3d6b42]">标题</span>
                <input
                  className={`${input} w-full`}
                  value={editingPaper.title}
                  onChange={(e) => setEditingPaper({ ...editingPaper, title: e.target.value })}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#3d6b42]">分类</span>
                <input
                  className={`${input} w-full`}
                  placeholder="如 硕士学位论文"
                  value={editingPaper.category}
                  onChange={(e) => setEditingPaper({ ...editingPaper, category: e.target.value })}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#3d6b42]">阶段</span>
                <select
                  aria-label="论文阶段"
                  className={`${input} w-full`}
                  value={editingPaper.status}
                  onChange={(e) => setEditingPaper({ ...editingPaper, status: e.target.value })}
                >
                  {STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#3d6b42]">主题</span>
                <input
                  className={`${input} w-full`}
                  placeholder="研究主题"
                  value={editingPaper.topic}
                  onChange={(e) => setEditingPaper({ ...editingPaper, topic: e.target.value })}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#3d6b42]">投稿去向</span>
                <input
                  className={`${input} w-full`}
                  placeholder="目标期刊 / 会议"
                  value={editingPaper.venue}
                  onChange={(e) => setEditingPaper({ ...editingPaper, venue: e.target.value })}
                />
              </label>
            </div>
            <div className="sticky bottom-0 z-10 -mx-5 mt-4 flex justify-end gap-2 border-t border-[#78aa78]/25 bg-[#fbfdf9] px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => setEditingPaper(null)}
                className="flex-none rounded-xl border border-[#78aa78]/40 bg-white/80 px-3 py-1.5 text-sm font-bold text-[#3d6b42]"
              >
                取消
              </button>
              <button type="button" onClick={() => void savePaperEditor()} className={addBtn}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
