import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

// Muse 双向同步接口：Obsidian DDL <-> 网站任务
// 鉴权：请求头 x-sync-secret 必须等于环境变量 SYNC_SECRET
// 数据访问：SUPABASE_SERVICE_ROLE_KEY（仅服务端，绝不下发前端）

type SyncItem = { title: string; date: string; done?: boolean };
type TodoSyncItem = { title: string; date: string; done?: boolean; important?: boolean };

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function resolveUserId(supabase: NonNullable<ReturnType<typeof adminClient>>) {
  const email = process.env.SYNC_USER_EMAIL;
  if (!email) return null;
  const { data, error } = await supabase.auth.admin.listUsers({ perPage: 200 });
  if (error) return null;
  return data.users.find((u) => u.email === email)?.id ?? null;
}

export async function POST(req: NextRequest) {
  const secret = process.env.SYNC_SECRET;
  if (!secret || req.headers.get('x-sync-secret') !== secret) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const supabase = adminClient();
  if (!supabase) return NextResponse.json({ error: 'server not configured' }, { status: 500 });
  const userId = await resolveUserId(supabase);
  if (!userId) return NextResponse.json({ error: 'sync user not found' }, { status: 500 });

  const body = await req.json().catch(() => ({}));
  const action = body.action as string;

  if (action === 'list') {
    const { data, error } = await supabase
      .from('tasks')
      .select('id,title,date,status,priority,description')
      .eq('user_id', userId)
      .gte('date', new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10))
      .order('date', { ascending: true }).limit(300);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ tasks: data });
  }

  if (action === 'upsert') {
    const items = (body.items ?? []) as SyncItem[];
    const results: { title: string; date: string; op: string }[] = [];
    for (const item of items) {
      if (!item.title || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
      const { data: existing } = await supabase
        .from('tasks')
        .select('id,status')
        .eq('user_id', userId)
        .eq('title', item.title)
        .eq('date', item.date)
        .limit(1);
      const status = item.done ? 'completed' : 'pending';
      if (existing && existing.length > 0) {
        // Obsidian 侧标完成 -> 网站同步完成；Obsidian 未完成但网站已完成时不回退（双向以完成为准）
        if (item.done && existing[0].status !== 'completed') {
          await supabase.from('tasks').update({ status: 'completed' }).eq('id', existing[0].id);
          results.push({ title: item.title, date: item.date, op: 'completed' });
        } else {
          results.push({ title: item.title, date: item.date, op: 'exists' });
        }
      } else {
        const { error } = await supabase.from('tasks').insert([
          {
            user_id: userId,
            title: item.title,
            date: item.date,
            priority: 'high',
            status,
            tags: ['study'],
            description: 'Obsidian DDL 同步',
          },
        ]);
        results.push({ title: item.title, date: item.date, op: error ? `error:${error.message}` : 'created' });
      }
    }
    return NextResponse.json({ results });
  }


  if (action === 'upsert-todo') {
    // Obsidian 今日待办 -> 网站普通待办（description 为空，与 DDL 区分）
    const items = (body.items ?? []) as TodoSyncItem[];
    const results: { title: string; date: string; op: string }[] = [];
    for (const item of items) {
      if (!item.title || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
      const { data: existing } = await supabase
        .from('tasks')
        .select('id,status')
        .eq('user_id', userId)
        .eq('title', item.title)
        .eq('date', item.date)
        .limit(1);
      if (existing && existing.length > 0) {
        if (item.done && existing[0].status !== 'completed') {
          await supabase.from('tasks').update({ status: 'completed' }).eq('id', existing[0].id);
          results.push({ title: item.title, date: item.date, op: 'completed' });
        } else {
          results.push({ title: item.title, date: item.date, op: 'exists' });
        }
      } else {
        const { error } = await supabase.from('tasks').insert([
          {
            user_id: userId,
            title: item.title,
            date: item.date,
            priority: item.important ? 'high' : 'medium',
            status: item.done ? 'completed' : 'pending',
            tags: [],
            description: '',
          },
        ]);
        results.push({ title: item.title, date: item.date, op: error ? `error:${error.message}` : 'created' });
      }
    }
    return NextResponse.json({ results });
  }

  if (action === 'home') {
    const payload = body.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return NextResponse.json({ error: 'payload must be an object' }, { status: 400 });
    }
    const { error } = await supabase
      .from('home_sync')
      .upsert(
        { user_id: userId, payload, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (action === 'get-home') {
    const { data, error } = await supabase.from('home_sync').select('payload,updated_at').eq('user_id', userId).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ home: data });
  }

  if (action === 'messages') {
    // 对方发来的鼓励类留言（鼓励一下/夸夸/加油），供 Muse 轮询后微信提醒
    const { data, error } = await supabase
      .from('messages')
      .select('id,content,created_at,sender_id')
      .eq('receiver_id', userId)
      .or("content.like.♥ 鼓励一下%,content.like.♥ 夸夸%,content.like.👏 加油%")
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ messages: data });
  }

  return NextResponse.json({ error: 'unknown action' }, { status: 400 });
}
