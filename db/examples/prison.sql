-- The prison dungeon of docs/target-spec.md §7.5, seeded into db/schema.sql,
-- followed by the queries the game needs. Run against a fresh schema:
--   psql -v ON_ERROR_STOP=1 -f db/schema.sql -f db/examples/prison.sql
-- Ticks: 1 tick = 1 game second. Night 1 starts at tick 0.

-- Name lookups. The tool layer does this for the agents, who only ever use names.
create function iid(n text) returns bigint language sql stable as $$ select id from identity  where name = n $$;
create function did(n text) returns bigint language sql stable as $$ select id from dimension where name = n $$;
create function pid(d text, n text) returns bigint language sql stable as
  $$ select p.id from partition p join dimension d on d.id = p.dimension_id where d.name = $1 and p.name = $2 $$;
create function now_tick() returns bigint language sql stable as $$ select tick from clock where name = 'world' $$;
create function cur_seq() returns bigint language sql stable as $$ select max(seq) from event $$;
-- "from now on" and "the record from this event on"
create function from_now() returns int8range language sql stable as $$ select int8range(now_tick(), null) $$;
create function from_seq() returns int8range language sql stable as $$ select int8range(cur_seq(), null) $$;

-- ===========================================================================
-- Seed
-- ===========================================================================
insert into clock values ('world', 0);
insert into event (game_tick, role, kind, body) values (0, 'meta', 'seed', 'The prison dungeon.');

insert into identity (name, kind, archetype, created_seq) values
  ('Ash', 'actor', null, 1), ('Jan', 'actor', 'guard', 1),
  ('cell door', 'thing', 'door', 1), ('armoury door', 'thing', 'door', 1), ('gate', 'thing', 'gate', 1),
  ('iron key', 'thing', 'key', 1), ('Harbour Watch', 'collective', null, 1);

insert into dimension (name, shape, cardinality, created_seq) values
  ('time', 'ordered', 'many', 1),
  ('space', 'graph', 'one', 1),
  ('door state', 'ordered', 'one', 1),
  ('alert', 'numeric', 'one', 1),
  ('held by', 'set', 'one', 1);                -- one holder at a time: exclusive possession for free
insert into dimension (name, shape, cardinality, induced_by, created_seq) values
  ('member of Harbour Watch', 'set', 'many', iid('Harbour Watch'), 1);

-- Partitions. Paths are filled in by the trigger-free helper below for readability.
insert into partition (dimension_id, name, scale, span, path, created_seq) values
  (did('time'), 'night 1', 4, int8range(0, 43200), 'x', 1);
insert into partition (dimension_id, name, scale, path, created_seq) values
  (did('space'), 'prison', 2, 'x', 1);
insert into partition (dimension_id, parent_id, name, scale, path, created_seq)
  select did('space'), pid('space','prison'), n, 1, 'x', 1
  from unnest(array['cell','corridor','guardroom','armoury','yard','gate']) n;
insert into partition (dimension_id, name, ord, path, created_seq)
  select did('door state'), n, o, 'x', 1 from (values ('open',0),('closed',1),('locked',2)) v(n,o);
insert into partition (dimension_id, name, identity_id, path, created_seq)
  select did('held by'), name, id, 'x', 1 from identity where kind = 'actor';
insert into partition (dimension_id, name, path, created_seq) values
  (did('member of Harbour Watch'), 'sergeant', 'x', 1);

-- Materialise containment paths (p<id>.p<id>...).
with recursive t as (
  select id, ('p' || id)::ltree as path from partition where parent_id is null
  union all
  select c.id, t.path || ('p' || c.id) from partition c join t on c.parent_id = t.id
)
update partition p set path = t.path from t where t.id = p.id;

insert into edge (dimension_id, a, b, via_id, cost_ticks, valid, tx, source_seq) values
  (did('space'), pid('space','cell'),      pid('space','corridor'),  iid('cell door'),    10, from_now(), from_seq(), 1),
  (did('space'), pid('space','corridor'),  pid('space','guardroom'), null,               20, from_now(), from_seq(), 1),
  (did('space'), pid('space','corridor'),  pid('space','yard'),      null,               30, from_now(), from_seq(), 1),
  (did('space'), pid('space','guardroom'), pid('space','armoury'),   iid('armoury door'), 10, from_now(), from_seq(), 1),
  (did('space'), pid('space','yard'),      pid('space','gate'),      iid('gate'),        20, from_now(), from_seq(), 1);

insert into association (identity_id, dimension_id, partition_id, value, brief, single, valid, tx, source_seq) values
  (iid('Ash'), did('space'), pid('space','cell'), null, 'wakes on wet straw, wrists raw', true, from_now(), from_seq(), 1),
  (iid('Jan'), did('space'), pid('space','guardroom'), null, 'dozing over cards', true, from_now(), from_seq(), 1),
  (iid('Jan'), did('member of Harbour Watch'), pid('member of Harbour Watch','sergeant'), null, 'sergeant, ten years in', false, from_now(), from_seq(), 1),
  (iid('iron key'), did('held by'), pid('held by','Jan'), null, 'on a ring at his belt', true, from_now(), from_seq(), 1),
  (iid('cell door'), did('door state'), pid('door state','locked'), null, 'rusted, but the lock is new', true, from_now(), from_seq(), 1),
  (iid('gate'), did('door state'), pid('door state','locked'), null, 'iron, bolted from outside', true, from_now(), from_seq(), 1),
  (iid('Harbour Watch'), did('alert'), null, 0, 'the night watch is bored', true, from_now(), from_seq(), 1);
-- Note: the armoury door has no door-state yet. It is still at rung 0 (a brief, §7.5).
update identity set brief = 'a heavy door at the far end of the guardroom' where name = 'armoury door';

-- ===========================================================================
-- Q1. What is here, now? (context for the narrator: Ash's room)
-- Carried things have no space association of their own; they are where their holder is.
-- ===========================================================================
\echo '--- Q1 what is in the guardroom now'
with here as (select pid('space','guardroom') as p),
present as (
  select f.identity_id, f.brief from fact f, here
  where f.dimension_id = did('space') and f.partition_id = here.p and f.valid @> now_tick()
)
select i.name, pr.brief, null as carried_by from present pr join identity i on i.id = pr.identity_id
union all
select i.name, f.brief, holder.name from fact f
  join partition hp on hp.id = f.partition_id
  join present pr on pr.identity_id = hp.identity_id
  join identity holder on holder.id = hp.identity_id
  join identity i on i.id = f.identity_id
  where f.dimension_id = did('held by') and f.valid @> now_tick();

-- ===========================================================================
-- Q2. Where can Ash get to right now, and how long does it take?
-- Pathfinding over edges that are passable now (the door they run through is not locked).
-- Doors with no recorded state are 'unknown' and stop the route: the referee must rule.
-- In code we would load this small subgraph and run A*; the CTE shows the data suffices.
-- ===========================================================================
\echo '--- Q2 reachable from the corridor now'
with recursive passable as (
  select e.a, e.b, e.cost_ticks from edge e
  where e.dimension_id = did('space') and upper_inf(e.tx) and e.valid @> now_tick()
    and (e.via_id is null or exists (
      select 1 from fact s where s.identity_id = e.via_id and s.dimension_id = did('door state')
        and s.valid @> now_tick() and s.partition_id <> pid('door state','locked')))
),
both_ways as (select a, b, cost_ticks from passable union all select b, a, cost_ticks from passable),
reach(p, ticks, route) as (
  select pid('space','corridor'), 0::bigint, array[pid('space','corridor')]
  union all
  select w.b, r.ticks + w.cost_ticks, r.route || w.b
  from reach r join both_ways w on w.a = r.p where not w.b = any(r.route)
)
select distinct on (p) (select name from partition where id = p) as place, ticks
from reach order by p, ticks;

-- ===========================================================================
-- Q3. A turn: Ash attempts the lock, the referee rules, state changes, Ash moves.
-- One transaction. Validators (generated from rules) run before commit.
-- ===========================================================================
\echo '--- Q3 attempt, ruling, state change and move in one transaction'
begin;
update clock set tick = 60 where name = 'world';
insert into event (game_tick, actor_id, role, kind, body)
  values (now_tick(), iid('Ash'), 'player', 'attempt', 'I work the lock with the bent nail I pulled from the straw.');
insert into event (game_tick, role, kind, caused_by, payload)
  values (now_tick(), 'referee', 'ruling', cur_seq(), '{"door": "cell door"}');
insert into ruling (seq, attempt_seq, action, difficulty, outcome, cost, rationale, tags)
  values (cur_seq(), cur_seq() - 1, 'pick a simple lock with an improvised tool', 3, 'success_with_cost',
          '{"ticks": 300, "alert": 1}', 'new lock, poor tool: slow and noisy', '{lock,improvised-tool,noise}');
-- the cost: time passes, the watch stirs
update clock set tick = tick + 300 where name = 'world';
update association set valid = int8range(lower(valid), now_tick())
  where identity_id = iid('Harbour Watch') and dimension_id = did('alert') and upper_inf(valid) and upper_inf(tx);
insert into association (identity_id, dimension_id, value, brief, single, valid, tx, source_seq)
  values (iid('Harbour Watch'), did('alert'), 1, 'someone heard scraping metal', true, from_now(), from_seq(), cur_seq());
-- the door is now closed, not locked
update association set valid = int8range(lower(valid), now_tick())
  where identity_id = iid('cell door') and dimension_id = did('door state') and upper_inf(valid) and upper_inf(tx);
insert into association (identity_id, dimension_id, partition_id, brief, single, valid, tx, source_seq)
  values (iid('cell door'), did('door state'), pid('door state','closed'), 'the lock hangs open', true, from_now(), from_seq(), cur_seq());
-- Ash steps into the corridor (move tool: adjacent only, edge now passable)
insert into event (game_tick, actor_id, role, kind, payload)
  values (now_tick(), iid('Ash'), 'player', 'move', '{"to": "corridor"}');
update association set valid = int8range(lower(valid), now_tick())
  where identity_id = iid('Ash') and dimension_id = did('space') and upper_inf(valid) and upper_inf(tx);
insert into association (identity_id, dimension_id, partition_id, brief, single, valid, tx, source_seq)
  values (iid('Ash'), did('space'), pid('space','corridor'), 'barefoot on cold flagstones', true, from_now(), from_seq(), cur_seq());
commit;
select now_tick() as now;

-- ===========================================================================
-- Q4. Hard guardrail: an identity cannot be in two rooms at once.
-- ===========================================================================
\echo '--- Q4 expect a conflict: Ash in the yard while also in the corridor'
begin;
insert into association (identity_id, dimension_id, partition_id, single, valid, tx, source_seq)
  values (iid('Ash'), did('space'), pid('space','yard'), true, from_now(), from_seq(), cur_seq());
\set ON_ERROR_STOP 0
commit;
\set ON_ERROR_STOP 1

-- ===========================================================================
-- Q5. Ash's trace through space and time (spec §3.3).
-- ===========================================================================
\echo '--- Q5 trace of Ash'
select p.name as place, f.valid, f.brief from fact f join partition p on p.id = f.partition_id
where f.identity_id = iid('Ash') and f.dimension_id = did('space') order by lower(f.valid);

-- ===========================================================================
-- Q6. Beliefs. Ash thinks the key hangs in the armoury. Ash does know Jan is a sergeant.
-- An actor's view = its own belief rows, else the true rows it knows about.
-- ===========================================================================
\echo '--- Q6 what Ash believes'
insert into event (game_tick, role, kind, body) values (now_tick(), 'narrator', 'narration',
  'Through the bars you heard the sergeant say the keys go back to the armoury at dawn.');
insert into association (identity_id, dimension_id, partition_id, brief, believer_id, single, valid, tx, source_seq)
  select iid('iron key'), did('space'), pid('space','armoury'), 'keys go back to the armoury', iid('Ash'), true, from_now(), from_seq(), cur_seq();
insert into knowledge (actor_id, association_id, learned_tick, learned_seq, how)
  select iid('Ash'), id, now_tick(), cur_seq(), 'told' from fact
  where identity_id = iid('Jan') and dimension_id = did('member of Harbour Watch');

create view belief as   -- per actor: own beliefs override known truths about the same identity and dimension
  select b.believer_id as actor_id, b.* from association b where b.believer_id is not null and upper_inf(b.tx)
  union all
  select k.actor_id, f.* from knowledge k join fact f on f.id = k.association_id
  where not exists (select 1 from association b where b.believer_id = k.actor_id and upper_inf(b.tx)
                      and b.identity_id = f.identity_id and b.dimension_id = f.dimension_id and b.valid && f.valid);
select i.name as about, d.name as dimension, p.name as partition, b.brief
from belief b join identity i on i.id = b.identity_id join dimension d on d.id = b.dimension_id
left join partition p on p.id = b.partition_id
where b.actor_id = iid('Ash') and b.valid @> now_tick();

-- ===========================================================================
-- Q7. Retcon: the referee rules that Jan was in the yard from the start, not the guardroom.
-- The old row is not edited: its tx range is closed and a corrected row is recorded.
-- ===========================================================================
\echo '--- Q7 retcon, then the world now and as recorded before the retcon'
begin;
insert into event (game_tick, role, kind, body) values (now_tick(), 'referee', 'retcon',
  'Out of character: Jan was posted in the yard all night; the guardroom line was a slip.');
update association set tx = int8range(lower(tx), cur_seq())
  where identity_id = iid('Jan') and dimension_id = did('space') and upper_inf(tx);
insert into association (identity_id, dimension_id, partition_id, brief, single, valid, tx, source_seq)
  values (iid('Jan'), did('space'), pid('space','yard'), 'pacing by the gate', true, int8range(0, null), from_seq(), cur_seq());
commit;
select 'now' as view, p.name from fact f join partition p on p.id = f.partition_id
  where f.identity_id = iid('Jan') and f.dimension_id = did('space') and f.valid @> 0::bigint
union all
select 'as recorded at seq 2', p.name from association a join partition p on p.id = a.partition_id
  where a.identity_id = iid('Jan') and a.dimension_id = did('space') and a.believer_id is null
    and a.valid @> 0::bigint and a.tx @> 2::bigint;

-- ===========================================================================
-- Q8. Zoom: what contains the cell, and everything inside the prison.
-- ===========================================================================
\echo '--- Q8 zoom out from the cell, zoom into the prison'
select string_agg(a.name, ' > ' order by nlevel(a.path)) as containment
from partition c join partition a on a.path @> c.path where c.id = pid('space','cell');
select i.name, p.name as place from fact f join partition p on p.id = f.partition_id join identity i on i.id = f.identity_id
where f.dimension_id = did('space') and f.valid @> now_tick()
  and p.path <@ (select path from partition where id = pid('space','prison'));

-- ===========================================================================
-- Q9. Case law: earlier rulings on similar actions (full text here; vectors in production).
-- ===========================================================================
\echo '--- Q9 precedent for "force a lock"'
select action, difficulty, outcome, cost from ruling
where to_tsvector('english', action) @@ websearch_to_tsquery('english', 'lock') or tags && '{lock}';

-- ===========================================================================
-- Q10. The two readings of §7.2: one dimension (who is in the Watch?) and one identity (what is Jan?).
-- ===========================================================================
\echo '--- Q10 members of the Harbour Watch; everything about Jan'
select i.name, p.name as rank from fact f join identity i on i.id = f.identity_id join partition p on p.id = f.partition_id
where f.dimension_id = did('member of Harbour Watch') and f.valid @> now_tick();
select d.name as dimension, coalesce(p.name, f.value::text) as at, f.brief
from fact f join dimension d on d.id = f.dimension_id left join partition p on p.id = f.partition_id
where f.identity_id = iid('Jan') and f.valid @> now_tick();
