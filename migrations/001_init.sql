create table if not exists app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

create table if not exists users (
  id text primary key,
  email text not null unique,
  username text not null unique,
  password_hash text not null,
  rating integer not null default 1200,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id text not null references users(id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists sessions_user_id_idx on sessions(user_id);

create table if not exists games (
  id text primary key,
  white_user_id text references users(id),
  black_user_id text references users(id),
  white_name text not null,
  black_name text not null,
  time_control text not null,
  result_winner text,
  result_reason text not null,
  rated boolean not null default false,
  pgn text not null default '',
  white_rating_before integer,
  black_rating_before integer,
  white_rating_after integer,
  black_rating_after integer,
  ended_at timestamptz not null default now()
);

create index if not exists games_white_user_id_idx on games(white_user_id);
create index if not exists games_black_user_id_idx on games(black_user_id);
