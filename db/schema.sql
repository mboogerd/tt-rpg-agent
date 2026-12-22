-- World-state store: schema sketch for the core model of docs/target-spec.md §7.
-- See docs/technical-design.md for the reasoning. PostgreSQL 16+.
--
-- One campaign = one Postgres schema. Forking a campaign = copying the schema.
-- Time has two axes (docs/technical-design.md §4):
--   beats : story order. Every in-world moment is a beat. Total per timeline,
--           partial across timelines.
--   ticks : in-world seconds, optional and possibly fuzzy. Each beat has a
--           range of possible ticks, exact only where play tracks time.
-- Every fact carries two ranges:
--   valid : the beats during which the fact holds in the world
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
  beat        bigint not null,             -- the in-world moment it belongs to (out-of-character events: the current beat)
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

-- ---------------------------------------------------------------------------
-- Time (spec §7.2: time is a partial order; clocks are optional).
-- Beats on one timeline are totally ordered. Across timelines they are ordered only
-- through beat_link. How much in-world time passes between beats may be unknown.
-- ---------------------------------------------------------------------------
-- A timeline is the sequence of beats of one actor, or of a group playing together.
create table timeline (
  id          bigint generated always as identity primary key,
  name        text not null unique,
  brief       text,
  created_seq bigint not null references event(seq)
);

-- A stretch is a run of beats on one timeline under one regime:
--   free     : conversational play, time not tracked (beats have no fixed duration)
--   governed : a subsystem counts time exactly (combat rounds, exploration turns)
--   skip     : a fast-forward ("we sleep until morning"), one beat with a coarse duration
create table stretch (
  id          bigint generated always as identity primary key,
  timeline_id bigint not null references timeline(id),
  mode        text not null check (mode in ('free','governed','skip')),
  unit_ticks  bigint,                      -- governed: length of one round or turn
  rule_id     bigint,                      -- governed: the subsystem (rule) that runs it
  -- Turn state, governed stretches only. Code runs the turns; the referee only answers questions.
  regime        text check (regime in ('exploration','conflict')),
  order_rule    text,                      -- conflict: swappable rule that says who is next ('rotation' is the default)
  participants  bigint[] not null default '{}', -- identities taking part, in rotation order
  next_actor_id bigint,                    -- whose turn it is
  round         int not null default 1,
  ends_when     text,                      -- what ends the stretch, e.g. 'nobody can act on another, or one calm round'
  brief       text,
  created_seq bigint not null references event(seq),
  check (regime is null or mode = 'governed'),
  check (regime is distinct from 'conflict' or order_rule is not null)
);

create table beat (
  n           bigint primary key,          -- creation order: one linear extension of the partial order,
                                           -- used for storage and ranges; compare across timelines with order_of()
  timeline_id bigint not null references timeline(id),
  prev        bigint references beat(n),   -- previous beat on the same timeline
  stretch_id  bigint not null references stretch(id),
  dur_min     bigint not null default 0,   -- in-world seconds since prev: at least
  dur_max     bigint,                      -- ... at most; null = unknown
  pin         bigint,                      -- exact tick, once fixed by a ruling or narration
  brief       text,
  created_seq bigint not null references event(seq),
  check (dur_max is null or dur_max >= dur_min)
);

-- Order across timelines: "before happened no later than after", with an optional gap.
create table beat_link (
  before      bigint not null references beat(n),
  after       bigint not null references beat(n),
  gap_min     bigint not null default 0,
  gap_max     bigint,
  quote       text,                        -- the words that established it
  source_seq  bigint not null references event(seq),
  primary key (before, after),
  check (gap_max is null or gap_max >= gap_min)
);

-- "Now" is a cursor per timeline.
create table clock (
  timeline_id bigint primary key references timeline(id),
  beat        bigint not null references beat(n)
);

-- All order constraints as edges: steps along a timeline, plus links across them.
create view beat_edge as
  select prev as a, n as b, dur_min as gap_min, dur_max as gap_max from beat where prev is not null
  union all
  select before, after, gap_min, gap_max from beat_link;

-- Move a timeline on by one beat: dur_min/dur_max seconds since its previous beat.
create function advance(p_stretch bigint, p_min bigint, p_max bigint, p_brief text) returns bigint
language plpgsql as $$
declare t bigint; p bigint; nn bigint;
begin
  select timeline_id into t from stretch where id = p_stretch;
  select c.beat into p from clock c where c.timeline_id = t;
  select coalesce(max(n), 0) + 1 into nn from beat;
  insert into beat (n, timeline_id, prev, stretch_id, dur_min, dur_max, brief, created_seq)
    values (nn, t, p, p_stretch, p_min, p_max, p_brief, (select max(seq) from event));
  insert into clock values (t, nn) on conflict (timeline_id) do update set beat = excluded.beat;
  return nn;
end $$;

-- 'before', 'after', 'same' or 'unordered'.
create function order_of(x bigint, y bigint) returns text language sql stable as $$
  with recursive fwd(n) as (select x union select e.b from beat_edge e join fwd on e.a = fwd.n),
                 bwd(n) as (select x union select e.a from beat_edge e join bwd on e.b = bwd.n)
  select case when x = y then 'same'
              when exists (select 1 from fwd where n = y) then 'before'
              when exists (select 1 from bwd where n = y) then 'after'
              else 'unordered' end
$$;

-- Possible in-world time of every beat: bounds propagation over a simple temporal
-- network (pins are anchors, edges carry min/max gaps), Bellman-Ford style.
-- lo/hi are null where nothing bounds them. consistent = false means the pins and
-- gaps contradict each other: a validator must reject the change, or it is a retcon.
create function beat_bounds() returns table (n bigint, lo bigint, hi bigint, consistent boolean)
language plpgsql as $$
declare changed bigint; c bigint; i int := 0; lim int;
begin
  if to_regclass('pg_temp._bb') is not null then drop table pg_temp._bb; end if;
  create temp table _bb as select b.n, b.pin::numeric as lo, b.pin::numeric as hi from beat b;
  select count(*) + 1 into lim from beat;
  loop
    changed := 0; i := i + 1;
    update _bb v set lo = x.v from (select e.b k, max(u.lo + e.gap_min) v from beat_edge e join _bb u on u.n = e.a
      where u.lo is not null group by e.b) x where x.k = v.n and (v.lo is null or x.v > v.lo);
    get diagnostics c = row_count; changed := changed + c;
    update _bb v set hi = x.v from (select e.b k, min(u.hi + e.gap_max) v from beat_edge e join _bb u on u.n = e.a
      where u.hi is not null and e.gap_max is not null group by e.b) x where x.k = v.n and (v.hi is null or x.v < v.hi);
    get diagnostics c = row_count; changed := changed + c;
    update _bb v set lo = x.v from (select e.a k, max(u.lo - e.gap_max) v from beat_edge e join _bb u on u.n = e.b
      where u.lo is not null and e.gap_max is not null group by e.a) x where x.k = v.n and (v.lo is null or x.v > v.lo);
    get diagnostics c = row_count; changed := changed + c;
    update _bb v set hi = x.v from (select e.a k, min(u.hi - e.gap_min) v from beat_edge e join _bb u on u.n = e.b
      where u.hi is not null group by e.a) x where x.k = v.n and (v.hi is null or x.v < v.hi);
    get diagnostics c = row_count; changed := changed + c;
    exit when changed = 0 or i > lim;
  end loop;
  return query select b.n, b.lo::bigint, b.hi::bigint,
    (i <= lim) and (b.lo is null or b.hi is null or b.lo <= b.hi) from _bb b;
end $$;
create view beat_time as select * from beat_bounds();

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
  strength    jsonb not null default '{}',     -- position on the axes of spec §7.2, e.g. {"order": "total", "distance": "bounded"}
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
  span        int8range,                      -- for the time dimension: beats covered by "night 1"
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
  cost_ticks  bigint not null default 0,        -- in-world seconds to traverse (used when time is tracked)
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
  value       numrange,                        -- numeric dimensions: the possible values ([3,3] when exact)
  brief       text,
  quote       text,                            -- the words this fact rests on (spec §7.2: no stronger than its words)
  believer_id bigint references identity(id),  -- null = ground truth; set = this actor's (possibly false) belief
  valid       int8range not null,
  tx          int8range not null,
  single      boolean not null default false,  -- copy of dimension.cardinality = 'one' (constraints can't join)
  source_seq  bigint not null references event(seq),
  check (partition_id is null or value is null),
  -- Hard guardrail for the cardinality template, enforced by the database itself:
  -- in a 'one' dimension an identity is in at most one partition at any beat, per believer.
  constraint one_partition_at_a_time exclude using gist (
    identity_id with =, dimension_id with =, (coalesce(believer_id, 0)) with =,
    valid with &&, tx with &&
  ) where (single) deferrable initially deferred
);
create index assoc_where on association using gist (dimension_id, partition_id, valid) where (upper_inf(tx));
create index assoc_who   on association (identity_id, dimension_id) where (upper_inf(tx));

-- Spec §7.2: a value only becomes stronger through a new source. A refinement replaces a
-- row (closes its tx) with one that is at least as strong on every axis: a partition inside
-- the old one, or a range inside the old range. Anything else is a retcon, not a refinement.
create function refines(old_id bigint, new_partition bigint, new_value numrange) returns boolean
language sql stable as $$
  select case
    when o.partition_id is not null then new_partition is not null and exists (
      select 1 from partition np, partition op
      where np.id = new_partition and op.id = o.partition_id and np.path <@ op.path)
    when o.value is not null then new_value is not null and new_value <@ o.value
    else true end                                  -- a brief-only fact can be refined into anything it entails
  from association o where o.id = old_id
$$;

-- What an actor knows: links to true associations (no copying). False beliefs are
-- association rows with believer_id set.
create table knowledge (
  actor_id       bigint not null references identity(id),
  association_id bigint not null references association(id),
  learned_beat   bigint not null,
  learned_seq    bigint not null references event(seq),
  how            text not null default 'witnessed',  -- witnessed, told, inferred
  ended_beat     bigint,                             -- when the actor saw the fact end; null = as far as they know it still holds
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
  changes     jsonb not null default '[]',     -- what the ruling changed; each entry says how it can be noticed (sight, sound + loudness, none)
  hidden      boolean not null default false,  -- the player is not told there was a roll, and neither is the narrator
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

-- What each actor believes now: the last thing they learned about an identity in a
-- dimension, until they learn otherwise. Nothing is written when a change goes unnoticed,
-- so the old belief stands and may be false.
--   * Sources are links to true facts (knowledge) and the actor's own belief rows.
--   * The latest one wins. If the actor saw that very fact end, they believe nothing
--     about it, rather than falling back to something older.
--   * A refinement does not reach actors who did not notice it: they keep the vaguer fact.
--     A retcon does remove the fact, so it must re-link whoever knew it to the corrected row.
create view belief as
  with learned as (
    select k.actor_id, k.how, k.learned_beat, k.learned_seq, k.ended_beat, a.*
      from knowledge k join association a on a.id = k.association_id
      where a.believer_id is null
        and not exists (select 1 from event e where e.seq = upper(a.tx) and e.kind = 'retcon')
    union all
    select a.believer_id, 'own', lower(a.valid), a.source_seq, upper(a.valid), a.*
      from association a where a.believer_id is not null and upper_inf(a.tx)
  ),
  latest as (
    select distinct on (actor_id, identity_id, dimension_id,
                        case when not single then coalesce(partition_id::text, value::text) end) *
    from learned
    order by actor_id, identity_id, dimension_id,
             case when not single then coalesce(partition_id::text, value::text) end,
             learned_beat desc, learned_seq desc, id desc
  )
  select * from latest where ended_beat is null;
