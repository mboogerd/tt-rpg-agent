-- The prison dungeon of docs/target-spec.md §7.5, seeded into db/schema.sql,
-- followed by the queries the game needs. Run against a fresh schema:
--   psql -v ON_ERROR_STOP=1 -f db/schema.sql -f db/examples/prison.sql
-- Story order is counted in beats. In-world time (ticks, 1 tick = 1 second) is tracked
-- only where play needs it: midnight of night 1 is tick 0.

-- Name lookups. The tool layer does this for the agents, who only ever use names.
create function iid(n text) returns bigint language sql stable as $$ select id from identity  where name = n $$;
create function did(n text) returns bigint language sql stable as $$ select id from dimension where name = n $$;
create function pid(d text, n text) returns bigint language sql stable as
  $$ select p.id from partition p join dimension d on d.id = p.dimension_id where d.name = $1 and p.name = $2 $$;
create function now_beat() returns bigint language sql stable as   -- now, on the players' timeline
  $$ select c.beat from clock c join timeline t on t.id = c.timeline_id where t.name = 'party' $$;
create function cur_seq() returns bigint language sql stable as $$ select max(seq) from event $$;
-- "from now on" and "the record from this event on"
create function from_now() returns int8range language sql stable as $$ select int8range(now_beat(), null) $$;
create function from_seq() returns int8range language sql stable as $$ select int8range(cur_seq(), null) $$;

-- ===========================================================================
-- Seed
-- ===========================================================================
insert into event (beat, role, kind, body) values (1, 'meta', 'seed', 'The prison dungeon.');
-- The game opens in free play. The first beat is pinned: around midnight of night 1.
insert into timeline (name, brief, created_seq) values ('party', 'Ash, the player character', 1);
insert into stretch (timeline_id, mode, brief, created_seq) values (1, 'free', 'Ash comes to in the cell', 1);
select advance(1, 0, null, 'Ash wakes; the harbour bell has just struck midnight') as beat \gset
update beat set pin = 0 where n = 1;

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
  (did('time'), 'night 1', 4, int8range(1, null), 'x', 1);   -- open until play leaves the night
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
  (iid('Harbour Watch'), did('alert'), null, numrange(0, 0, '[]'), 'the night watch is bored', true, from_now(), from_seq(), 1);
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
  where f.dimension_id = did('space') and f.partition_id = here.p and f.valid @> now_beat()
)
select i.name, pr.brief, null as carried_by from present pr join identity i on i.id = pr.identity_id
union all
select i.name, f.brief, holder.name from fact f
  join partition hp on hp.id = f.partition_id
  join present pr on pr.identity_id = hp.identity_id
  join identity holder on holder.id = hp.identity_id
  join identity i on i.id = f.identity_id
  where f.dimension_id = did('held by') and f.valid @> now_beat();

-- ===========================================================================
-- Q2. Where can Ash get to right now, and how long does it take?
-- Pathfinding over edges that are passable now (the door they run through is not locked).
-- Doors with no recorded state are 'unknown' and stop the route: the referee must rule.
-- In code we would load this small subgraph and run A*; the CTE shows the data suffices.
-- ===========================================================================
\echo '--- Q2 reachable from the corridor now'
with recursive passable as (
  select e.a, e.b, e.cost_ticks from edge e
  where e.dimension_id = did('space') and upper_inf(e.tx) and e.valid @> now_beat()
    and (e.via_id is null or exists (
      select 1 from fact s where s.identity_id = e.via_id and s.dimension_id = did('door state')
        and s.valid @> now_beat() and s.partition_id <> pid('door state','locked')))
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
-- First some free play: nobody says how long it takes.
insert into event (beat, actor_id, role, kind, body)
  values (now_beat(), iid('Ash'), 'player', 'utterance', 'Hello? Anyone there? I need water!');
select advance(1, 0, null, 'Ash shouts for a while; no one comes') as beat \gset

begin;
insert into event (beat, actor_id, role, kind, body)
  values (now_beat(), iid('Ash'), 'player', 'attempt', 'I work the lock with the bent nail I pulled from the straw.');
-- The referee switches to governed time: from here the escape is counted in seconds.
insert into event (beat, role, kind, caused_by, payload)
  values (now_beat(), 'referee', 'ruling', cur_seq(), '{"door": "cell door"}');
insert into ruling (seq, attempt_seq, action, difficulty, outcome, cost, rationale, tags)
  values (cur_seq(), cur_seq() - 1, 'pick a simple lock with an improvised tool', 3, 'success_with_cost',
          '{"ticks": 300, "alert": 1}', 'new lock, poor tool: slow and noisy', '{lock,improvised-tool,noise}');
insert into stretch (timeline_id, mode, unit_ticks, brief, created_seq) values (1, 'governed', 60, 'the escape, in one-minute turns', cur_seq());
-- the cost: five minutes pass, the watch stirs
select advance(2, 300, 300, 'the lock gives with a screech') as beat \gset
update association set valid = int8range(lower(valid), now_beat())
  where identity_id = iid('Harbour Watch') and dimension_id = did('alert') and upper_inf(valid) and upper_inf(tx);
insert into association (identity_id, dimension_id, value, brief, single, valid, tx, source_seq)
  values (iid('Harbour Watch'), did('alert'), numrange(1, 1, '[]'), 'someone heard scraping metal', true, from_now(), from_seq(), cur_seq());
-- the door is now closed, not locked
update association set valid = int8range(lower(valid), now_beat())
  where identity_id = iid('cell door') and dimension_id = did('door state') and upper_inf(valid) and upper_inf(tx);
insert into association (identity_id, dimension_id, partition_id, brief, single, valid, tx, source_seq)
  values (iid('cell door'), did('door state'), pid('door state','closed'), 'the lock hangs open', true, from_now(), from_seq(), cur_seq());
-- Ash steps into the corridor (move tool: adjacent only, edge now passable, costs the edge's 10 seconds)
insert into event (beat, actor_id, role, kind, payload)
  values (now_beat(), iid('Ash'), 'player', 'move', '{"to": "corridor"}');
select advance(2, 10, 10, 'Ash slips into the corridor') as beat \gset
update association set valid = int8range(lower(valid), now_beat())
  where identity_id = iid('Ash') and dimension_id = did('space') and upper_inf(valid) and upper_inf(tx);
insert into association (identity_id, dimension_id, partition_id, brief, single, valid, tx, source_seq)
  values (iid('Ash'), did('space'), pid('space','corridor'), 'barefoot on cold flagstones', true, from_now(), from_seq(), cur_seq());
commit;
select now_beat() as now;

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
select p.name as place, f.valid as beats, t.lo as from_tick_earliest, t.hi as from_tick_latest, f.brief
from fact f join partition p on p.id = f.partition_id join beat_time t on t.n = lower(f.valid)
where f.identity_id = iid('Ash') and f.dimension_id = did('space') order by lower(f.valid);

-- ===========================================================================
-- Q6. Beliefs. Ash thinks the key hangs in the armoury. Ash does know Jan is a sergeant.
-- An actor's view (belief) = the last thing it learned, from its own belief rows or true rows it knows about.
-- ===========================================================================
\echo '--- Q6 what Ash believes'
insert into event (beat, role, kind, body) values (now_beat(), 'narrator', 'narration',
  'Through the bars you heard the sergeant say the keys go back to the armoury at dawn.');
insert into association (identity_id, dimension_id, partition_id, brief, believer_id, single, valid, tx, source_seq)
  select iid('iron key'), did('space'), pid('space','armoury'), 'keys go back to the armoury', iid('Ash'), true, from_now(), from_seq(), cur_seq();
insert into knowledge (actor_id, association_id, learned_beat, learned_seq, how)
  select iid('Ash'), id, now_beat(), cur_seq(), 'told' from fact
  where identity_id = iid('Jan') and dimension_id = did('member of Harbour Watch');

select i.name as about, d.name as dimension, p.name as partition, b.brief
from belief b join identity i on i.id = b.identity_id join dimension d on d.id = b.dimension_id
left join partition p on p.id = b.partition_id
where b.actor_id = iid('Ash');

-- ===========================================================================
-- Q7. Retcon: the referee rules that Jan was in the yard from the start, not the guardroom.
-- The old row is not edited: its tx range is closed and a corrected row is recorded.
-- ===========================================================================
\echo '--- Q7 retcon, then the world now and as recorded before the retcon'
begin;
insert into event (beat, role, kind, body) values (now_beat(), 'referee', 'retcon',
  'Out of character: Jan was posted in the yard all night; the guardroom line was a slip.');
update association set tx = int8range(lower(tx), cur_seq())
  where identity_id = iid('Jan') and dimension_id = did('space') and upper_inf(tx);
insert into association (identity_id, dimension_id, partition_id, brief, single, valid, tx, source_seq)
  values (iid('Jan'), did('space'), pid('space','yard'), 'pacing by the gate', true, int8range(1, null), from_seq(), cur_seq());
commit;
select 'now' as view, p.name from fact f join partition p on p.id = f.partition_id
  where f.identity_id = iid('Jan') and f.dimension_id = did('space') and f.valid @> 1::bigint
union all
select 'as recorded at seq 2', p.name from association a join partition p on p.id = a.partition_id
  where a.identity_id = iid('Jan') and a.dimension_id = did('space') and a.believer_id is null
    and a.valid @> 1::bigint and a.tx @> 2::bigint;

-- ===========================================================================
-- Q8. Zoom: what contains the cell, and everything inside the prison.
-- ===========================================================================
\echo '--- Q8 zoom out from the cell, zoom into the prison'
select string_agg(a.name, ' > ' order by nlevel(a.path)) as containment
from partition c join partition a on a.path @> c.path where c.id = pid('space','cell');
select i.name, p.name as place from fact f join partition p on p.id = f.partition_id join identity i on i.id = f.identity_id
where f.dimension_id = did('space') and f.valid @> now_beat()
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
where f.dimension_id = did('member of Harbour Watch') and f.valid @> now_beat();
select d.name as dimension, coalesce(p.name, f.value::text) as at, f.brief
from fact f join dimension d on d.id = f.dimension_id left join partition p on p.id = f.partition_id
where f.identity_id = iid('Jan') and f.valid @> now_beat();

-- ===========================================================================
-- Q11. Fuzzy time. Story order is always known; clock time only where something needs it.
-- ===========================================================================
\echo '--- Q11a possible in-world time of every beat (Ash shouted for an unknown while)'
select n, s.mode, t.lo, t.hi, b.brief from beat b join stretch s on s.id = b.stretch_id join beat_time t using (n) order by n;

-- The guard changes at 02:00 (tick 7200). Has it happened by now? Only if the earliest possible
-- time is past it; not yet only if the latest is before it; otherwise the referee must pin.
\echo '--- Q11b has the 02:00 guard change happened? before and after the referee pins the shouting'
create view guard_change as
  select case when t.lo >= 7200 then 'yes' when t.hi < 7200 then 'no' else 'undecided: referee must pin' end as answer
  from beat_time t where t.n = now_beat();
select * from guard_change;
insert into event (beat, role, kind, body) values (now_beat(), 'referee', 'pin',
  'Ash shouted until the bell struck the quarter: 00:15.');
update beat set pin = 900 where n = 2;
select * from guard_change;

-- A fast-forward: Ash hides in the hay of the yard until dawn, five to seven hours.
-- Night 1 ends and day 2 is named after the fact, as a time partition over beats.
\echo '--- Q11c skip to morning, then free play again'
begin;
insert into event (beat, actor_id, role, kind, body) values (now_beat(), iid('Ash'), 'player', 'skip', 'I hide in the hay and wait for dawn.');
insert into stretch (timeline_id, mode, brief, created_seq) values (1, 'skip', 'hiding until dawn', cur_seq());
select advance(3, 5 * 3600, 7 * 3600, 'grey light over the wall') as beat \gset
update partition set span = int8range(1, now_beat()) where name = 'night 1';
insert into partition (dimension_id, name, scale, span, path, created_seq)
  values (did('time'), 'day 2', 4, int8range(now_beat(), null), 'x', cur_seq());
update partition set path = ('p' || id)::ltree where name = 'day 2';
insert into stretch (timeline_id, mode, brief, created_seq) values (1, 'free', 'the morning', cur_seq());
select advance(4, 0, null, 'carts rattle in through the gate') as beat \gset
commit;
select n, t.lo, t.hi, b.brief from beat b join beat_time t using (n) where n >= 5 order by n;
select p.name, p.span from partition p where p.dimension_id = did('time') order by lower(p.span);

-- A pin that contradicts what is known is rejected: dawn cannot be 01:00.
\echo '--- Q11d inconsistent pin: dawn at 01:00 contradicts at least five hours of hiding'
begin;
update beat set pin = 3600 where n = 5;
select n, lo, hi, consistent from beat_time where not consistent order by n;
rollback;

-- ===========================================================================
-- Q12. Parallel timelines. Jan's night runs on its own timeline, unordered with Ash's
-- until something links them.
-- ===========================================================================
\echo '--- Q12a Jan nods off on his own timeline: is that before or after the lock screeched (beat 3)?'
insert into timeline (name, brief, created_seq) values ('Jan', 'Jan''s night, as an NPC agent plays it', cur_seq());
insert into stretch (timeline_id, mode, brief, created_seq) values (2, 'free', 'Jan on watch', cur_seq());
select advance(5, 0, null, 'Jan sits down on a crate by the gate') as jan1 \gset
select advance(5, 0, null, 'Jan nods off') as jan2 \gset
select order_of(:jan2, 3) as jan_nods_off_vs_lock, (select lo from beat_time where n = :jan2) as lo, (select hi from beat_time where n = :jan2) as hi;

\echo '--- Q12b the narrator says "Jan was already snoring when the lock screeched": now it is ordered and bounded'
insert into event (beat, role, kind, body) values (now_beat(), 'narrator', 'narration',
  'Out in the yard, Jan was already snoring when the lock screeched.');
insert into beat_link (before, after, quote, source_seq) values (:jan2, 3, 'already snoring when the lock screeched', cur_seq());
select order_of(:jan2, 3) as jan_nods_off_vs_lock, order_of(:jan1, 5) as jan_sits_vs_dawn, order_of(:jan2, 2) as jan_vs_shouting;
select n, lo, hi from beat_time where n in (:jan1, :jan2);

-- ===========================================================================
-- Q13. No stronger than the words. "A few guards" is two to four; only a new source narrows it.
-- ===========================================================================
\echo '--- Q13 a vague headcount, a refinement that is allowed, and one that is not'
insert into dimension (name, shape, cardinality, strength, created_seq)
  values ('headcount', 'numeric', 'one', '{"identity": "nominal", "order": "total", "distance": "exact", "origin": "anchored"}', cur_seq());
insert into event (beat, role, kind, body) values (now_beat(), 'narrator', 'narration', 'A few guards of the Watch stand at the gate.');
insert into association (identity_id, dimension_id, value, quote, single, valid, tx, source_seq)
  values (iid('Harbour Watch'), did('headcount'), numrange(2, 4, '[]'), 'a few guards', true, from_now(), from_seq(), cur_seq());
select value, quote from fact where dimension_id = did('headcount');
-- Ash counts them: the narrator says it, which is the new source.
select id as vague_id from fact where dimension_id = did('headcount') \gset
select refines(:vague_id, null, numrange(4, 4, '[]')) as "four is a refinement", refines(:vague_id, null, numrange(6, 6, '[]')) as "six is a refinement";
begin;
insert into event (beat, role, kind, body) values (now_beat(), 'narrator', 'refine', 'You count them: four.');
update association set tx = int8range(lower(tx), cur_seq()) where id = :vague_id;
insert into association (identity_id, dimension_id, value, quote, single, valid, tx, source_seq)
  select identity_id, dimension_id, numrange(4, 4, '[]'), 'You count them: four.', true, valid, from_seq(), cur_seq()
  from association where id = :vague_id;
commit;
select value, quote from fact where dimension_id = did('headcount');

-- ===========================================================================
-- Q14. Beliefs go stale instead of blank. Jan saw Ash in the corridor. Ash slips out unseen,
-- so Jan still believes 'corridor'. (Everyone shares the party timeline here, as in the MVP.)
-- ===========================================================================
\echo '--- Q14a Jan did not see Ash leave: truth and belief differ'
insert into knowledge (actor_id, association_id, learned_beat, learned_seq)
  select iid('Jan'), id, now_beat(), cur_seq() from fact
  where identity_id = iid('Ash') and dimension_id = did('space') and valid @> now_beat();
create view ash_whereabouts as
  select (select p.name from fact f join partition p on p.id = f.partition_id
            where f.identity_id = iid('Ash') and f.dimension_id = did('space') and f.valid @> now_beat()) as truth,
         (select p.name from belief b join partition p on p.id = b.partition_id
            where b.actor_id = iid('Jan') and b.identity_id = iid('Ash') and b.dimension_id = did('space')) as jan_believes;
begin;
insert into event (beat, actor_id, role, kind, payload) values (now_beat(), iid('Ash'), 'player', 'move', '{"to": "guardroom"}');
select advance(4, 20, 20, 'Ash slips into the guardroom') as beat \gset
update association set valid = int8range(lower(valid), now_beat())
  where identity_id = iid('Ash') and dimension_id = did('space') and believer_id is null and upper_inf(valid) and upper_inf(tx);
insert into association (identity_id, dimension_id, partition_id, single, valid, tx, source_seq)
  values (iid('Ash'), did('space'), pid('space','guardroom'), true, from_now(), from_seq(), cur_seq());
commit;
select * from ash_whereabouts;

\echo '--- Q14b Jan looks and finds the corridor empty: no belief about where Ash is'
insert into event (beat, actor_id, role, kind) values (now_beat(), iid('Jan'), 'npc', 'look');
update knowledge k set ended_beat = now_beat() from association a
  where a.id = k.association_id and k.actor_id = iid('Jan') and a.identity_id = iid('Ash') and a.dimension_id = did('space') and k.ended_beat is null;
select * from ash_whereabouts;

\echo '--- Q14c Jan concludes that Ash fled to the armoury: a false belief of Jan''s own'
insert into association (identity_id, dimension_id, partition_id, brief, believer_id, single, valid, tx, source_seq)
  values (iid('Ash'), did('space'), pid('space','armoury'), 'where else could they go', iid('Jan'), true, from_now(), from_seq(), cur_seq());
select * from ash_whereabouts;

\echo '--- Q14d Jan sees Ash in the guardroom: the own belief is closed, the truth is linked'
begin;
insert into event (beat, actor_id, role, kind) values (now_beat(), iid('Jan'), 'npc', 'look');
select advance(4, 20, 20, 'Jan steps into the guardroom doorway') as beat \gset
update association set valid = int8range(lower(valid), now_beat())
  where believer_id = iid('Jan') and identity_id = iid('Ash') and dimension_id = did('space') and upper_inf(valid) and upper_inf(tx);
insert into knowledge (actor_id, association_id, learned_beat, learned_seq)
  select iid('Jan'), id, now_beat(), cur_seq() from fact
  where identity_id = iid('Ash') and dimension_id = did('space') and valid @> now_beat();
commit;
select * from ash_whereabouts;

-- ===========================================================================
-- Q15. Turn state. Jan wants to stop Ash and can: conflict opens, and after Ash's turn
-- the rotation passes to Jan. A hidden ruling is recorded but marked as not to be shown.
-- ===========================================================================
\echo '--- Q15 a conflict stretch with a turn order, and a hidden ruling'
begin;
insert into event (beat, actor_id, role, kind, body) values (now_beat(), iid('Ash'), 'player', 'attempt', 'I snatch the key from his belt.');
insert into stretch (timeline_id, mode, unit_ticks, regime, order_rule, participants, next_actor_id, ends_when, brief, created_seq)
  values (1, 'governed', 6, 'conflict', 'rotation', array[iid('Ash'), iid('Jan')], iid('Ash'),
          'nobody can act on another, or one calm round', 'the struggle for the key', cur_seq());
-- the rotation rule: the next participant, back to the first after the last
update stretch set next_actor_id = coalesce(participants[array_position(participants, next_actor_id) + 1], participants[1]),
                   round = round + (array_position(participants, next_actor_id) = cardinality(participants))::int
  where regime = 'conflict';
insert into event (beat, role, kind, caused_by) values (now_beat(), 'referee', 'ruling', cur_seq());
insert into ruling (seq, attempt_seq, action, difficulty, outcome, hidden, rationale, tags)
  values (cur_seq(), cur_seq() - 1, 'notice a tripwire in passing', 3, 'failure', true, 'dark, and in a hurry', '{perception,trap}');
commit;
select s.regime, s.order_rule, s.round, i.name as next from stretch s join identity i on i.id = s.next_actor_id;
select action, outcome, hidden from ruling where hidden;
