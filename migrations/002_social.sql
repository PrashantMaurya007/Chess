alter table users add column if not exists google_id text unique;
alter table users add column if not exists is_admin boolean not null default false;
alter table users add column if not exists flagged boolean not null default false;

create table if not exists rating_history (
  id text primary key,
  user_id text not null references users(id),
  game_id text,
  rating integer not null,
  created_at timestamptz not null default now()
);
create index if not exists rating_history_user_idx on rating_history(user_id, created_at);

create table if not exists friendships (
  requester_id text not null references users(id),
  addressee_id text not null references users(id),
  status text not null,
  created_at timestamptz not null default now(),
  primary key (requester_id, addressee_id)
);

create table if not exists blocks (
  blocker_id text not null references users(id),
  blocked_id text not null references users(id),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

create table if not exists mutes (
  muter_id text not null references users(id),
  muted_id text not null references users(id),
  created_at timestamptz not null default now(),
  primary key (muter_id, muted_id)
);

create table if not exists reports (
  id text primary key,
  reporter_id text not null references users(id),
  target_id text not null references users(id),
  reason text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists puzzle_solves (
  user_id text not null references users(id),
  puzzle_date text not null,
  solved_at timestamptz not null default now(),
  primary key (user_id, puzzle_date)
);

create table if not exists anticheat_flags (
  id text primary key,
  user_id text not null references users(id),
  game_id text,
  reason text not null,
  score real not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists tournaments (
  id text primary key,
  name text not null,
  time_control text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled'
);

create table if not exists tournament_players (
  tournament_id text not null references tournaments(id),
  user_id text not null references users(id),
  score real not null default 0,
  games integer not null default 0,
  primary key (tournament_id, user_id)
);
