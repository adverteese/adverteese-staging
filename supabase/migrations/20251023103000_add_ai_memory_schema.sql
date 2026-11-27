-- Enable required extensions
create extension if not exists "pgcrypto";
create extension if not exists vector;

-- Sessions to group conversations per user and context
create table if not exists public.ai_assistant_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  page_context text,
  created_at timestamptz not null default now()
);

alter table public.ai_assistant_sessions enable row level security;

create policy "Users can view their AI sessions"
on public.ai_assistant_sessions
for select
using (auth.uid() = user_id);

create policy "Users can create their AI sessions"
on public.ai_assistant_sessions
for insert
with check (auth.uid() = user_id);

-- Conversation messages
create table if not exists public.ai_assistant_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.ai_assistant_sessions(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ai_assistant_messages_session_created_idx
  on public.ai_assistant_messages (session_id, created_at);

alter table public.ai_assistant_messages enable row level security;

create policy "Users can view their AI messages"
on public.ai_assistant_messages
for select
using (auth.uid() = user_id);

create policy "Users can insert their AI messages"
on public.ai_assistant_messages
for insert
with check (auth.uid() = user_id);

-- Long-term knowledge store for retrieval augmented generation
create table if not exists public.ai_user_knowledge (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  topic text,
  summary text not null,
  detail text,
  source text,
  embedding vector(1536),
  tags text[] default '{}',
  importance smallint default 0,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ai_user_knowledge_user_idx
  on public.ai_user_knowledge (user_id, created_at desc);

create unique index if not exists ai_user_knowledge_user_topic_idx
  on public.ai_user_knowledge (user_id, topic)
  where topic is not null;

-- Vector similarity index (requires a subsequent ANALYZE after initial load)
create index if not exists ai_user_knowledge_embedding_idx
  on public.ai_user_knowledge
  using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

alter table public.ai_user_knowledge enable row level security;

create policy "Users can view their AI knowledge"
on public.ai_user_knowledge
for select
using (auth.uid() = user_id);

create policy "Users can upsert their AI knowledge"
on public.ai_user_knowledge
for insert
with check (auth.uid() = user_id);

create policy "Users can update their AI knowledge"
on public.ai_user_knowledge
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- Similarity search helper
create or replace function public.match_ai_user_knowledge(
  p_user_id uuid,
  p_query_embedding vector(1536),
  p_match_count integer default 5,
  p_similarity_threshold double precision default 0.5
)
returns table (
  id uuid,
  topic text,
  summary text,
  detail text,
  tags text[],
  importance smallint,
  similarity double precision
)
language sql
stable
as $$
  select
    k.id,
    k.topic,
    k.summary,
    k.detail,
    k.tags,
    k.importance,
    1 - (k.embedding <#> p_query_embedding) as similarity
  from public.ai_user_knowledge as k
  where k.user_id = p_user_id
    and k.embedding is not null
    and 1 - (k.embedding <#> p_query_embedding) >= p_similarity_threshold
  order by k.embedding <#> p_query_embedding
  limit p_match_count;
$$;

grant execute on function public.match_ai_user_knowledge to authenticated, service_role;
