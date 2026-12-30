---
layout: default
title: "Lesson 28 — Replication, read replicas, failover, backup and recovery"
---
# Lesson 28 — Replication, read replicas, failover, backup and recovery

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 27](27_acid_isolation_mvcc_locking.md)

**Phase:** 3 — Data architecture and caching · **Prerequisites:** Lesson 27 · **Study time:** 6 hours

---

## 0. Retrieval warm-up

1. What does durability not protect against?
<details markdown="1"><summary>Answer</summary>A bad DELETE, or loss of the only storage (Lesson 27).</details>

{:start="2"}
2. What is the write-ahead log?
<details markdown="1"><summary>Answer</summary>The ordered record of changes, made durable before data pages are (Lesson 26).</details>

{:start="3"}
3. 99.9% availability allows roughly how much downtime in a 30-day month?
<details markdown="1"><summary>Answer</summary>About 43 minutes (Lesson 2).</details>

## Learning objectives

- Explain streaming replication, synchronous and asynchronous.
- Handle replica lag, including read-your-writes.
- Describe failover and its dangers.
- Define RPO and RTO and design backups that meet them.

## 1. Context

One database server is one failure away from an outage, and one wrong statement away from data loss. These are different problems with different tools.

## 2. Intuition

A **replica** is a live copy that follows along, mistakes included. A **backup** is a photograph of the past. You need the first to stay open and the second to undo damage.

## 3. Replication

The primary streams its write-ahead log to replicas, which replay it.

```mermaid
flowchart LR
  App -->|writes| P[(Primary)]
  P -->|WAL stream| R[(Replica)]
  App -.->|lag-tolerant reads| R
  P -->|base backup and WAL archive| B[(Backup storage, separate account or region)]
```

| Mode | Commit waits for | Gains | Pays |
|---|---|---|---|
| Asynchronous | Primary only | Low latency, primary unaffected by replica | Recent commits can be lost on failover |
| Synchronous | Standby confirmation too | Much smaller loss window | Extra latency; writes can stall if the standby is unavailable |

In PostgreSQL, `synchronous_commit` levels decide what the standby must have done (written, flushed or applied). Only `remote_apply` makes the change visible to reads on that standby before commit returns.

**Physical** replication ships low-level WAL changes for the whole cluster. **Logical** replication sends row changes for chosen tables, useful for upgrades and migrations, with its own limits (schema changes are not replicated automatically).

Replicas add **read** capacity. They do not add write capacity: each replays the writes.

## 4. Lag and consistency

A user books, the next page reads from a replica, and the booking is missing.

| Technique | Idea | Cost |
|---|---|---|
| Read from primary | Critical reads stay there | Less offload |
| Sticky after write | A user reads primary for N seconds | N is a guess |
| LSN token | Read replica only if it has replayed your commit position | Plumbing and a fallback |
| `remote_apply` | Commit waits for replay | Write latency |

```ts
// after COMMIT on the primary
const { rows: [{ lsn }] } = await primary.query('SELECT pg_current_wal_lsn() AS lsn');
// later, before reading
const { rows: [{ ok }] } = await replica.query(
  'SELECT pg_last_wal_replay_lsn() >= $1::pg_lsn AS ok', [lsn]);
const source = ok ? replica : primary;
```

The check and the read must reach the **same** replica; with several behind one address this needs care.

## 5. Lab

```bash
# Run as the postgres user. Throwaway lab on ports 5601-5603.
set -e
B=/usr/lib/postgresql/16/bin; D=$(mktemp -d); mkdir $D/wal
q() { psql -h $D -p $1 -d postgres -Atc "$2"; }
start() { $B/pg_ctl -D $D/$1 -o "-p $2 -k $D" -l $D/$1.log -w start >/dev/null; }

$B/initdb -D $D/primary -A trust >/dev/null
cat >> $D/primary/postgresql.conf <<CONF
archive_mode = on
archive_command = 'cp %p $D/wal/%f'
CONF
start primary 5601
q 5601 "CREATE TABLE appointments (id int PRIMARY KEY, note text)" >/dev/null
$B/pg_basebackup -h $D -p 5601 -D $D/base            # backup for point-in-time recovery
$B/pg_basebackup -h $D -p 5601 -D $D/replica -R       # streaming replica
echo "recovery_min_apply_delay = '2s'" >> $D/replica/postgresql.conf
start replica 5602

echo "== stale read"
q 5601 "INSERT INTO appointments VALUES (1,'ana')" >/dev/null
LSN=$(q 5601 "SELECT pg_current_wal_lsn()")
echo "replica right after commit: $(q 5602 'SELECT count(*) FROM appointments') row(s)"
start_ns=$(date +%s%N)
until [ "$(q 5602 "SELECT pg_last_wal_replay_lsn() >= '$LSN'")" = t ]; do sleep 0.1; done
echo "caught up after $(( ($(date +%s%N)-start_ns)/1000000 )) ms: $(q 5602 'SELECT count(*) FROM appointments') row(s)"

echo "== point-in-time recovery"
q 5601 "INSERT INTO appointments VALUES (2,'luis')" >/dev/null
sleep 1; SAFE=$(q 5601 "SELECT now()"); sleep 1
q 5601 "DELETE FROM appointments" >/dev/null                  # the mistake
q 5601 "SELECT pg_switch_wal()" >/dev/null; sleep 3
echo "primary: $(q 5601 'SELECT count(*) FROM appointments'), replica: $(q 5602 'SELECT count(*) FROM appointments')"
cat >> $D/base/postgresql.conf <<CONF
archive_mode = off
restore_command = 'cp $D/wal/%f %p'
recovery_target_time = '$SAFE'
recovery_target_action = 'promote'
CONF
touch $D/base/recovery.signal
start base 5603
until [ "$(q 5603 'SELECT pg_is_in_recovery()')" = f ]; do sleep 0.2; done
echo "restored copy: $(q 5603 'SELECT count(*) FROM appointments') row(s)"

echo "== asynchronous failover"
$B/pg_ctl -D $D/replica -m immediate stop >/dev/null           # replica cut off
q 5601 "INSERT INTO appointments VALUES (3,'eva')" >/dev/null
echo "client was told committed; primary has $(q 5601 'SELECT count(*) FROM appointments') row"
$B/pg_ctl -D $D/primary -m immediate stop >/dev/null           # primary lost
start replica 5602
$B/pg_ctl -D $D/replica promote -w >/dev/null
echo "new primary has row 3: $(q 5602 'SELECT count(*) FROM appointments WHERE id = 3')"
$B/pg_ctl -D $D/replica stop >/dev/null; $B/pg_ctl -D $D/base stop >/dev/null
rm -rf $D
```

**Run** on PostgreSQL 16 (one machine, artificial 2 s apply delay). On macOS with the EDB installer, set `B=/Library/PostgreSQL/18/bin` and add it to `PATH`; PostgreSQL 18 gave the same results there.

- Replica immediately after commit: **0 rows**; caught up after about **2.0 s**.
- After the mistaken `DELETE`, primary and replica both had **0** rows.
- Point-in-time recovery produced a copy with **2** rows.
- After cutting the replica off and losing the primary, the promoted replica **did not have** the acknowledged row 3.

One machine says nothing about real network lag or recovery speed at your size.

## 6. Failover

```mermaid
sequenceDiagram
  participant M as Failover manager
  participant Old as Old primary
  participant New as Replica
  M->>Old: health check fails
  M->>Old: fence: ensure it cannot accept writes
  M->>New: promote
  M->>M: repoint clients
```

- **Detection is uncertain:** slow, partitioned and dead look alike. Fast timeouts cause false failovers.
- **Split brain:** two primaries accept writes. Fencing and a quorum-based manager reduce it (Lesson 50 covers the theory).
- **Clients** must reconnect: stale DNS and pooled connections delay recovery.
- **The old primary** may hold writes the new one lacks. It must be rewound or rebuilt, and those writes reconciled.

Use a managed service or a proven tool rather than your own script, and still learn what it promises.

## 7. Backup and recovery

**RPO:** how much data you can lose. **RTO:** how long recovery may take.

| Method | Restores to | Note |
|---|---|---|
| Logical dump (`pg_dump`) | Dump time | Portable, slow for large data |
| Base backup plus WAL archive | Almost any point after the backup | What the lab did |
| Storage snapshot | Snapshot time | Fast; confirm consistency |
| Replica | Now | Not a backup |

Keep backups in a separate failure domain, encrypted, with deletion protection and restricted access. **A backup you have not restored is a hope.**

After a mistake, often restore beside production and copy back only the damaged rows, so that later good writes survive.

## 8. Quantitative example

**Assumptions:** 500 GB database, restore at 200 MB/s, then WAL replay taking 20 minutes.

- Copy: 500,000 MB / 200 = 2,500 s ≈ **42 minutes**.
- Total ≈ **62 minutes**, before anyone decides to restore.

This exceeds the 43-minute monthly budget of 99.9% in one incident. A promotable replica addresses hardware failure; it does not help with a bad `DELETE`.

For RPO, a WAL segment that is archived only when full can leave a long window on a quiet system. `archive_timeout` or continuous WAL streaming narrows it.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Automatic failover | Lower RTO | False positives, split-brain risk |
| Synchronous replica | Lower RPO | Latency and write availability |
| More replicas | Read capacity, options | Cost and operations |
| Delayed replica | Time to catch mistakes | Stale by design, not a full backup |

## 10. Failure scenarios

**A. Disk fills on the primary.** A replication slot retains WAL for a dead replica. *Fix:* monitor slots, set a limit.

**B. Reports cause replica lag or are cancelled.** Long queries conflict with replay. *Fix:* separate reporting replica, tune knowingly.

**C. Restore fails in an emergency.** Missing WAL or keys. *Fix:* scheduled restore drills.

**D. Attacker deletes database and backups.** Same credentials. *Fix:* isolated, immutable copies.

## 11. Production considerations

- Alert on lag in **time and bytes**, archive failures and backup age.
- Write and rehearse runbooks, including who decides.
- Check what your provider's plan really includes; retention and point-in-time recovery differ by product and tier.
- Deleted personal data persists in backups until they expire; document that.

## 12. Common mistakes

1. Calling a replica a backup.
2. Routing all reads to replicas without considering lag.
3. Never testing restore.
4. Quoting RPO and RTO nobody measured.
5. Forgetting other state: object storage, queues, secrets.

## 13. Practical exercises

No answers are given. Send yours for feedback.

**Level 1**
1. State RPO and RTO for appointments, audit logs and analytics, with reasons.

**Level 2**
2. Run the lab. Make the replica synchronous and observe a write when it is stopped.
3. Implement LSN-based read routing and test it with the delay.

**Level 3**
4. A developer ran `UPDATE` without `WHERE` 40 minutes ago; bookings continued. Write the recovery plan.

**Level 4**
5. Write a disaster recovery ADR for the clinic SaaS with cost, drills and triggers for revisiting.

## 14. System design questions

1. Design for loss of an entire region. What data can you lose, and what does less loss cost?
2. Which reads in your system can be stale, and for how long?

## 15. Interview preparation

**"Replica lag is causing bugs. Options?"** Classify reads, then primary, stickiness, position tokens or synchronous apply.

**"How do you know your backups work?"** Automated restores, integrity checks, measured RTO.

## 16. Key takeaways

- Replication is for availability and reads; backups are for recovery.
- Asynchronous replicas can lose acknowledged writes.
- Failover needs fencing.
- RPO and RTO must be measured.
- Practice restoring.

## References

- PostgreSQL, High Availability and Replication: https://www.postgresql.org/docs/current/high-availability.html
- PostgreSQL, Continuous Archiving and PITR: https://www.postgresql.org/docs/current/continuous-archiving.html
- PostgreSQL, Logical Replication: https://www.postgresql.org/docs/current/logical-replication.html
- Martin Kleppmann, *Designing Data-Intensive Applications* (O'Reilly).
- Google, *Site Reliability Engineering*, chapter on data integrity: https://sre.google/sre-book/data-integrity/

**Source types:** replication concepts are established; settings are PostgreSQL-specific. Lab results come from one machine. Section 8 uses assumptions.

**Next:** Lesson 29 — Partitioning, sharding and distributed databases.
