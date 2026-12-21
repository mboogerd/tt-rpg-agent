-- World-state store: schema sketch for the core model of docs/target-spec.md §7.
-- See docs/storage-design.md for the reasoning. PostgreSQL 16+.
--
-- One campaign = one Postgres schema. Forking a campaign = copying the schema.
-- Game time is counted in ticks (1 tick = 1 second of in-world time).
-- Every fact carries two ranges:
--   valid : the game ticks during which the fact holds in the world
--   tx    : the event sequence numbers during which this row is the record
--           (only retcons close a tx range; ordinary play closes valid ranges)

create extension if not exists btree_gist;
create extension if not exists ltree;
create extension if not exists vector;

-- ---------------------------------------------------------------------------
-- The log: every move, ruling, meta-move, retcon and line of narration.
-- Append-only. It records *why* things changed; the fact tables record *what*.
-- ---------------------------------------------------------------------------
create table event (
  seq         bigint generated always as identity primary key,
  recorded_at timestamptz not null default now(),
  game_tick   bigint not null,
  actor_id    bigint,                      -- the identity that acted (null for system)
  place_id    bigint,                      -- where it happened (space partition), for "what happened here"
  role        text not null check (role in ('player','npc','referee','narrator','meta','system')),
  kind        text not null,               -- 'attempt','ruling','move','travel','meta.add_dimension','retcon','narration',...
  payload     jsonb not null default '{}',
  caused_by   bigint references event(seq),-- attempt -> ruling -> state change chain
  body        text,                        -- prose: narration or player utterance (tier 1)
  embedding   vector(1024),
  tsv         tsvector generated always as (to_tsvector('simple', coalesce(body, ''))) stored
);
create index event_tsv on event using gin (tsv);
create index event_kind on event (kind, seq);
create index event_place on event (place_id, seq);

-- The world clock. "Now" is a cursor, not a partition (spec §7.6, first open question).
create table clock (
  name text primary key default 'world',
  tick bigint not null
);

-- ---------------------------------------------------------------------------
-- Identities: anything that persists and can be referred to.
-- ---------------------------------------------------------------------------
create table identity (
  id          bigint generated always as identity primary key,
  name        text not null,
  kind        text not null default 'thing',  -- thing, actor, collective, statement, place, ...
  archetype   text,                           -- template it was crystallised from (door, rope, guard)
  rung        smallint not null default 0,    -- ossification rung, spec §7.4
  brief       text,
  created_seq bigint not null references event(seq),
  embedding   vector(1024)
);
create index identity_name on identity (lower(name));

-- ---------------------------------------------------------------------------
-- Dimensions and their partitions.
-- ---------------------------------------------------------------------------
create table dimension (
  id          bigint generated always as identity primary key,
  name        text not null unique,
  shape       text check (shape in ('set','ordered','graph','numeric')), -- null = rung 0, briefs only
  cardinality text not null default 'many' check (cardinality in ('one','many')),
  induced_by  bigint references identity(id),   -- e.g. Harbour Watch induces 'member of Harbour Watch'
  rung        smallint not null default 0,
  brief       text,
  created_seq bigint not null references event(seq)
);

create table partition (
  id          bigint generated always as identity primary key,
  dimension_id bigint not null references dimension(id),
  parent_id   bigint references partition(id),
  path        ltree not null,                 -- materialised containment path: p1.p4.p9
  name        text not null,
  scale       smallint,                       -- log10 ladder (metres for space, seconds for time)
  ord         numeric,                        -- position, for ordered shapes
  span        int8range,                      -- for the time dimension: ticks covered by "night 1"
  identity_id bigint references identity(id), -- a partition reified as an identity, so it can carry associations
  brief       text,
  created_seq bigint not null references event(seq)
);
create index partition_path on partition using gist (path);
create index partition_dim on partition (dimension_id, parent_id);

-- Adjacency on top of containment (spec §7.2): data, not constraints.
create table edge (
  id          bigint generated always as identity primary key,
  dimension_id bigint not null references dimension(id),
  a           bigint not null references partition(id),
  b           bigint not null references partition(id),
  directed    boolean not null default false,
  via_id      bigint references identity(id),  -- the door, road or bridge this edge runs through
  cost_ticks  bigint not null default 0,        -- time to traverse
  brief       text,
  valid       int8range not null,
  tx          int8range not null,
  source_seq  bigint not null references event(seq)
);
create index edge_a on edge (a);
create index edge_b on edge (b);

-- ---------------------------------------------------------------------------
-- Associations: identity sits in a partition (or has a value) of a dimension.
-- ---------------------------------------------------------------------------
create table association (
  id          bigint generated always as identity primary key,
  identity_id bigint not null references identity(id),
  dimension_id bigint not null references dimension(id),
  partition_id bigint references partition(id),
  value       numeric,                         -- numeric dimensions
  brief       text,
  believer_id bigint references identity(id),  -- null = ground truth; set = this actor's (possibly false) belief
  valid       int8range not null,
  tx          int8range not null,
  single      boolean not null default false,  -- copy of dimension.cardinality = 'one' (constraints can't join)
  source_seq  bigint not null references event(seq),
  check (partition_id is null or value is null),
  -- Hard guardrail for the cardinality template, enforced by the database itself:
  -- in a 'one' dimension an identity is in at most one partition at any tick, per believer.
  constraint one_partition_at_a_time exclude using gist (
    identity_id with =, dimension_id with =, (coalesce(believer_id, 0)) with =,
    valid with &&, tx with &&
  ) where (single) deferrable initially deferred
);
create index assoc_where on association using gist (dimension_id, partition_id, valid) where (upper_inf(tx));
create index assoc_who   on association (identity_id, dimension_id) where (upper_inf(tx));

-- What an actor knows: links to true associations (no copying). False beliefs are
-- association rows with believer_id set.
create table knowledge (
  actor_id       bigint not null references identity(id),
  association_id bigint not null references association(id),
  learned_tick   bigint not null,
  learned_seq    bigint not null references event(seq),
  how            text not null default 'witnessed',  -- witnessed, told, inferred
  primary key (actor_id, association_id)
);

-- ---------------------------------------------------------------------------
-- Rules, rulings, archetypes and gaps.
-- ---------------------------------------------------------------------------
create table rule (                              -- "constraint" in the spec
  id          bigint generated always as identity primary key,
  name        text not null,
  template    text not null,                   -- cardinality, adjacency_movement, ordered_transition, cost, exclusive_possession, custom
  params      jsonb not null default '{}',
  dimension_ids bigint[] not null default '{}',
  code_ref    text,                            -- module + content hash for custom (agent-written) validators
  status      text not null default 'proposed' check (status in ('proposed','locked','retired')),
  created_seq bigint not null references event(seq)
);

create table ruling (                            -- case law
  seq         bigint primary key references event(seq),
  attempt_seq bigint not null references event(seq),
  action      text not null,                   -- the bare action, stripped of the player's pitch
  difficulty  smallint not null,
  outcome     text not null check (outcome in ('success','success_with_cost','failure_with_twist','failure')),
  cost        jsonb not null default '{}',
  rationale   text,
  tags        text[] not null default '{}',
  embedding   vector(1024)
);
create index ruling_tags on ruling using gin (tags);

create table archetype (
  name        text primary key,                -- door, rope, guard
  template    jsonb not null,                  -- default dimensions, associations and rules on crystallising
  created_seq bigint not null references event(seq)
);

create table gap (                               -- things the vocabulary could not express
  id          bigint generated always as identity primary key,
  description text not null,
  stopgap     text,
  seen        int not null default 1,
  created_seq bigint not null references event(seq)
);

-- ---------------------------------------------------------------------------
-- Convenience views.
-- ---------------------------------------------------------------------------
-- The current record (no retconned rows), ground truth only.
create view fact as
  select * from association where upper_inf(tx) and believer_id is null;
