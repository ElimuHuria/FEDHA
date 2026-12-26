-- Run once in Supabase > SQL Editor
create table entries (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  type text not null check (type in ('income','expense')),
  date date not null,
  amount numeric(14,2) not null check (amount > 0),
  description text not null
);
alter table entries enable row level security;
create policy "own entries only" on entries for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
