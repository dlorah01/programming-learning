---
layout: default
title: "Lesson 91 — Case study: payment processing"
---
# Lesson 91 — Case study: payment processing

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 90](90_case_booking.md)

**Phase:** 9 (case study) · **Prerequisites:** Lessons 52, 58 · **Study time:** 5–6 hours

## 0. Retrieval warm-up

1. What is an idempotency key?
2. Why does a transaction not cover a provider call?
3. What happens to a late payment for an expired hold?

<details markdown="1"><summary>Answers</summary>

1. An identifier that lets a repeated request be recognized and return the same result.
2. The provider is outside the database's commit.
3. Refund it or offer another slot.
</details>

## 1. Learning objectives

You will be able to:

- model payment states including **unknown**;
- record money in an append-only double-entry ledger;
- survive retries and repeated or reordered webhooks;
- reconcile against the provider;
- keep card data out of your systems.

Design it yourself for 30 minutes first.

## 2. Requirements

**Functional:** take deposits, refund fully or partly, show each clinic what it is owed, pay clinics out.

**Invariants:** no payment intended once is charged twice; every transaction balances per currency; history is never rewritten.

**Non-functional (assumed):** correctness before availability; full audit; records kept as law and contracts require.

**Ask:** who is the merchant of record? Which currencies and methods? Are funds held for clinics? Holding and moving other people's money can be regulated, so involve legal and finance.

## 3. Estimation (assumptions, not measurements)

If 30% of 200,000 daily bookings take a deposit: 60,000 payments/day ≈ 0.7/s average, perhaps 7/s peak. With four ledger lines each, about 88 million lines a year. Volume is modest; **correctness and recovery** dominate.

## 4. Design

```mermaid
flowchart LR
  B[Browser] -- card data --> Y[Payment provider]
  B --> A[Payments API]
  A --> DB[(Intents, ledger, outbox)]
  A --> Y
  Y -- signed webhooks --> H[Webhook intake] --> I[(Event inbox)]
  I --> W[Processor] --> DB
  REC[Daily reconciliation] --> DB
  REC --> Y
  REC --> OPS[Exceptions queue for people]
```

**Why.** Provider-hosted fields or pages keep card numbers away from your servers, which reduces your [PCI DSS](https://www.pcisecuritystandards.org/) scope but does not remove it. The inbox stores events quickly and processes them later.

**Failure points:** timeout with unknown result, webhooks repeated, delayed or out of order (see [Stripe's guidance](https://docs.stripe.com/webhooks)), processor bug, forged webhook, mismatch with the bank.

### 4.1 States

```mermaid
stateDiagram-v2
  [*] --> created
  created --> pending: sent to provider
  pending --> succeeded
  pending --> failed
  pending --> unknown: timeout
  unknown --> succeeded: query or webhook
  unknown --> failed: query or webhook
  succeeded --> refunded: fully
```

**Unknown is not failed.** Resolve it by querying the provider or retrying with the **same** [idempotency key](https://docs.stripe.com/api/idempotent_requests), within the provider's retention window. Transitions only move forward; an older event must not overwrite a newer state.

## 5. The ledger

A [double-entry](https://martinfowler.com/eaaDev/AccountingNarrative.html) transaction has lines that sum to zero. Here positive is a debit and negative a credit.

Money is an integer in minor units plus a currency. Currencies differ in decimal places, so keep that mapping explicit. Corrections are new entries.

## 6. Implementation lab

PostgreSQL 16; amounts and accounts are illustrative, not accounting advice.

```js
import pg from 'pg';
const c = new pg.Client({ host: process.env.PGHOST, port: Number(process.env.PGPORT), user: 'postgres', database: 'postgres' });
await c.connect();
const tryq = async (sql, p) => { try { return await c.query(sql, p); } catch (e) { try { await c.query('ROLLBACK'); } catch {} return { error: e.message }; } };

await c.query(`
  CREATE TABLE txn (id serial PRIMARY KEY, external_id text NOT NULL UNIQUE, kind text NOT NULL);
  CREATE TABLE entry (id serial PRIMARY KEY, txn_id int NOT NULL REFERENCES txn, account text NOT NULL,
                      currency char(3) NOT NULL, amount_minor bigint NOT NULL CHECK (amount_minor <> 0));
  CREATE FUNCTION must_balance() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF EXISTS (SELECT 1 FROM entry WHERE txn_id = NEW.txn_id GROUP BY currency HAVING sum(amount_minor) <> 0)
    THEN RAISE EXCEPTION 'transaction % does not balance', NEW.txn_id; END IF;
    RETURN NULL;
  END $$;
  CREATE CONSTRAINT TRIGGER balanced AFTER INSERT ON entry DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION must_balance();
  CREATE ROLE ledger_app;
  GRANT SELECT, INSERT ON txn, entry TO ledger_app;
  GRANT USAGE ON SEQUENCE txn_id_seq, entry_id_seq TO ledger_app;
  SET ROLE ledger_app;`);

// Positive = debit, negative = credit; each currency must sum to zero
async function post(externalId, kind, lines) {
  await c.query('BEGIN');
  const t = await tryq('INSERT INTO txn (external_id, kind) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id', [externalId, kind]);
  if (!t.rowCount) { await c.query('ROLLBACK'); return 'duplicate ignored'; }
  for (const [account, amount] of lines)
    await c.query(`INSERT INTO entry (txn_id, account, currency, amount_minor) VALUES ($1, $2, 'COP', $3)`, [t.rows[0].id, account, amount]);
  const r = await tryq('COMMIT');
  return r.error ?? 'posted';
}
const paid = [['provider_receivable', 8000000], ['clinic_payable', -7600000], ['platform_fees', -400000]];
console.log('webhook evt_1           :', await post('evt_1', 'capture', paid));
console.log('webhook evt_1 again     :', await post('evt_1', 'capture', paid));
console.log('one-sided posting       :', await post('evt_bad', 'capture', [['provider_receivable', 100]]));
console.log('edit history            :', (await tryq('UPDATE entry SET amount_minor = 1')).error);
console.log('refund as new entries   :', await post('ref_1', 'refund', paid.map(([a, v]) => [a, -v / 2])));
console.log('balances                :', (await c.query('SELECT account, sum(amount_minor)::int AS minor FROM entry GROUP BY account ORDER BY account'))
  .rows.map((r) => `${r.account}=${r.minor}`).join(' '));

// Reconciliation: our records against the provider's report
const ours = new Map((await c.query(`SELECT external_id, sum(amount_minor)::int AS minor FROM txn JOIN entry ON txn.id = txn_id
  WHERE account = 'provider_receivable' GROUP BY external_id`)).rows.map((r) => [r.external_id, r.minor]));
const report = new Map([['evt_1', 8000000], ['ref_1', -4000000], ['evt_2', 5000000]]);
for (const id of new Set([...ours.keys(), ...report.keys()]))
  if (ours.get(id) !== report.get(id)) console.log('mismatch                :', id, `ours=${ours.get(id)} provider=${report.get(id)}`);

console.log('\n0.1 + 0.2 as floating point:', 0.1 + 0.2);
await c.end();
```

Output:

```
webhook evt_1           : posted
webhook evt_1 again     : duplicate ignored
one-sided posting       : transaction 3 does not balance
edit history            : permission denied for table entry
refund as new entries   : posted
balances                : clinic_payable=-3800000 platform_fees=-200000 provider_receivable=4000000
mismatch                : evt_2 ours=undefined provider=5000000

0.1 + 0.2 as floating point: 0.30000000000000004
```

Read it:

- The repeated event posted nothing.
- The unbalanced transaction failed at commit. The app role could not edit history.
- A refund added entries instead of changing old ones.
- Reconciliation found a payment the provider has and we do not: a lost webhook or a bug.

Limits: the trigger checks balance, not that the accounts or amounts are right. A database owner can still change data, so restrict and audit that access. A balance by summing all rows needs snapshots at scale.

## 7. Webhook intake (not run)

```ts
@Post('webhooks/payments')
@HttpCode(200)
async receive(@Req() req: RawBodyRequest<Request>, @Headers('stripe-signature') sig: string) {
  const event = this.stripe.webhooks.constructEvent(req.rawBody!, sig, this.secret);
  await this.inbox.insertIfNew(event.id, event); // commit, then answer
}
```

Verify the signature on the raw body. Return success only after the event is stored. A worker applies the state change and ledger lines in one transaction.

## 8. Failure scenario: the double charge

A request times out. The client retries, the server creates a new key for each attempt, and the patient is charged twice.

Prevention: create the payment intent with its own id **before** calling out, derive the provider key from it, and enforce one active intent per booking. Response: find duplicates by reconciliation, refund, tell the patients, and fix the key.

## 9. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Hosted payment page | small card-data scope | less control of the experience |
| Own ledger | explainable balances | design and accounting care |
| Synchronous confirmation | instant answer | depends on provider latency |
| Second provider | survives one outage | routing, two reconciliations, unknowns across providers |

Never retry an unknown charge on a second provider; you may charge twice.

## 10. Common mistakes

1. Floating-point money.
2. Treating a timeout as failure.
3. Trusting the browser redirect as proof of payment.
4. Updating balances in place with no history.
5. Logging card data or secrets.
6. No one owning the exceptions queue.

## 11. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Write the ledger lines for a partial refund where the fee is not returned.

**Level 2.** Add a payment state machine that rejects backward transitions.

**Level 3.** Design clinic payouts: batching, holds, failures and statements.

**Level 4.** Design the reconciliation process, including timing differences, currency conversion, ownership and alerts.

## 12. System design questions

1. The provider is down for an hour. What still works?
2. How do you prove a clinic's balance to an auditor?
3. How do you change the fee rule without altering history?

## 13. Interview preparation

State the invariants, then idempotency, the unknown state, the ledger and reconciliation. Say clearly that no network call is exactly-once.

## 14. Key takeaways

- Unknown is a real state.
- Keys come from your stored intent.
- Append, never rewrite.
- Reconciliation is part of the design.

## References

- [Stripe webhooks](https://docs.stripe.com/webhooks)
- [Stripe idempotent requests](https://docs.stripe.com/api/idempotent_requests)
- [PCI Security Standards Council](https://www.pcisecuritystandards.org/)
- [Martin Fowler: Accounting patterns](https://martinfowler.com/eaaDev/AccountingNarrative.html)

**Source types:** provider behavior is vendor-specific; PCI scope and money rules depend on your case and are not legal advice; volumes are assumptions; the ledger design is convention and judgment; the lab was run; the NestJS code was not.

**Next:** Lesson 92 — Case study: e-commerce platform.
