---
layout: default
title: "Lesson 81 — Pipelines, artifacts, configuration, Terraform and GitOps"
---
# Lesson 81 — Pipelines, artifacts, configuration, Terraform and GitOps

[Index](index.md) · [Roadmap](00_roadmap.md) · [Learning journal](learning_journal.md) · Previous: [Lesson 80](80_cloud_service_map.md)

**Phase:** 8 · **Prerequisites:** Lessons 76, 80 · **Study time:** 4–5 hours

## 0. Retrieval warm-up

1. What makes an image reference immutable?
2. What is reconciliation?
3. Why prefer a role over a long-lived access key?

<details markdown="1"><summary>Answers</summary>

1. A content digest. A tag is a name that can be moved.
2. A loop that compares desired and actual state and acts on the difference.
3. Its credentials are temporary and tied to an identity.
</details>

## 1. Learning objectives

You will be able to:

- design a pipeline that builds once and promotes the same artifact;
- separate artifact, configuration and secrets;
- explain Terraform state, plan, apply and drift;
- compare push deployment with GitOps;
- protect the pipeline, which can change production.

## 2. Context and intuition

Delivery is repeatable when a new person, or a new region, can reach the same result from version control. Think of your frontend build: the lockfile makes dependencies repeatable. This lesson extends that idea to images, infrastructure and releases.

```mermaid
flowchart LR
  C[Commit] --> T[Test and scan] --> B[Build image once] --> R[(Registry<br/>digest)]
  R --> S[Deploy to staging] --> V{Checks pass<br/>and approval}
  V -- yes --> P[Deploy same digest to production]
  V -- no --> X[Stop]
  CFG[Environment config] --> S
  CFG --> P
  SEC[(Secret manager)] -. read at runtime .-> P
```

**Failure points:** a flaky test that people learn to rerun, a rebuilt artifact, a mutable reference, a pipeline credential that can do everything, and a staging environment unlike production.

## 3. Technical foundations

### 3.1 CI, delivery, deployment

- **Continuous integration:** merge small changes often and verify each one.
- **Continuous delivery:** every good build can be released; a person may decide when.
- **Continuous deployment:** every good build is released automatically.

### 3.2 Artifacts

Build once. Identify the result by digest and record the commit that produced it. Deploy that digest everywhere. Rebuilding per environment means you tested something else.

### 3.3 Configuration and secrets

| Kind | Example | Where |
|---|---|---|
| Code | booking rules | artifact |
| Configuration | `DB_HOST`, pool size | per environment, versioned |
| Secret | database password | secret manager, read at runtime |
| Flag | enable a new reminder flow | flag store (Lesson 82) |

Validate configuration at startup and fail fast. In Next.js, `NEXT_PUBLIC_` variables are [inlined at build time](https://nextjs.org/docs/app/guides/environment-variables), so they break "build once" if they differ per environment.

### 3.4 Terraform

You declare resources. Terraform compares the **configuration**, the **state** (its record of what it manages) and the **real infrastructure**, then shows a **plan**; `apply` performs it.

```mermaid
flowchart LR
  G[HCL in Git] --> PL[plan]
  ST[(Remote state<br/>locked, restricted)] --> PL
  CL[Cloud APIs] --> PL
  PL --> RV[Human review] --> AP[apply] --> CL
  AP --> ST
```

- Store state remotely, lock it, restrict access and keep versions.
- In the S3 backend, `use_lockfile` provides locking; DynamoDB locking is [deprecated](https://developer.hashicorp.com/terraform/language/backend/s3).
- `sensitive` only hides output; the value is [still stored](https://developer.hashicorp.com/terraform/language/manage-sensitive-data). Ephemeral values (1.10+) and write-only arguments (1.11+) keep values out of state and plan files where supported.
- Read every `delete` and replacement in a plan. A rename can destroy a resource; a `moved` block records the rename.
- Separate state by environment and blast radius.

### 3.5 Push deployment and GitOps

| | Push (pipeline deploys) | Pull (GitOps) |
|---|---|---|
| Who changes production | CI job | agent inside the platform |
| Credentials | held by or issued to CI | agent's own identity |
| Drift | noticed at the next run or by a check | compared continuously |
| Extra parts | few | an agent to run and secure |

The [OpenGitOps principles](https://opengitops.dev/) require desired state that is declarative, versioned and immutable, pulled automatically and continuously reconciled. A pipeline that only runs `apply` from Git is not all four. For your clinic SaaS on ECS, a push pipeline is enough; GitOps fits Kubernetes fleets well.

## 4. Implementation lab

It ran locally with Node and Git. The plan/apply part is a toy model, not Terraform.

```js
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 1. A tag can move; a commit id cannot
const dir = mkdtempSync(join(tmpdir(), 'l81-'));
const git = (...a) => execFileSync('git', ['-c', 'user.name=lab', '-c', 'user.email=lab@example.invalid', ...a],
  { cwd: dir, encoding: 'utf8' }).trim();
git('init', '-q');
const commit = (body) => { writeFileSync(join(dir, 'action.js'), body); git('add', '.'); git('commit', '-qm', body);
  return git('rev-parse', 'HEAD'); };
const reviewed = commit('build();');
git('tag', 'v1');
commit('build(); stealSecrets();');
git('tag', '-f', 'v1');
console.log('tag v1 runs       :', git('show', 'v1:action.js'));
console.log('pinned commit runs:', git('show', `${reviewed}:action.js`));
rmSync(dir, { recursive: true, force: true });

// 2. Build once, promote the same bytes
const digest = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
const build = (dep) => `app code + dependency ${dep}`;
console.log('\nrebuild per env   :', digest(build('1.4.0')), 'vs', digest(build('1.4.1')));
const artifact = digest(build('1.4.0'));
console.log('promote one build :', artifact, 'vs', artifact);

// 3. Toy plan/apply: desired (code), state (record), real (cloud)
const plan = (desired, state, real) => ({
  serial: state.serial,
  changes: [...new Set([...Object.keys(desired), ...Object.keys(state.res)])].flatMap((k) => {
    if (!desired[k]) return [`delete ${k}`];
    if (!real[k]) return [`create ${k}`];
    return JSON.stringify(desired[k]) === JSON.stringify(real[k]) ? [] : [`update ${k}`];
  }),
});
const apply = (p, desired, state, real) => {
  if (p.serial !== state.serial) return 'REJECTED: stale plan';
  for (const c of p.changes) {
    const [op, k] = c.split(' ');
    if (op === 'delete') { delete real[k]; delete state.res[k]; }
    else { real[k] = { ...desired[k] }; state.res[k] = { ...desired[k] }; }
  }
  state.serial++;
  return 'applied';
};
const desired = { api: { tasks: 3 }, db: { multiAz: true } };
const state = { serial: 0, res: {} }, real = {};
apply(plan(desired, state, real), desired, state, real);

real.db.multiAz = false; // someone edits the console
console.log('\ndrift plan        :', plan(desired, state, real).changes);

const old = plan({ ...desired, api: { tasks: 5 } }, state, real);
apply(plan(desired, state, real), desired, state, real); // a colleague applies first
console.log('old saved plan    :', apply(old, desired, state, real));
console.log('api renamed       :', plan({ web: { tasks: 3 }, db: desired.db }, state, real).changes);
```

Output:

```
tag v1 runs       : build(); stealSecrets();
pinned commit runs: build();

rebuild per env   : ef51c54024ea vs e0c17475eea6
promote one build : ef51c54024ea vs ef51c54024ea

drift plan        : [ 'update db' ]
old saved plan    : REJECTED: stale plan
api renamed       : [ 'create web', 'delete api' ]
```

Read it:

- The tag `v1` was moved and now runs different code. The commit id still gives what was reviewed.
- Rebuilding with a changed dependency produces a different artifact.
- A console edit appears as drift. A plan made against older state is refused.
- Renaming a key in the model means create plus delete.

## 5. A pipeline for the booking service (not run)

```yaml
name: release
on: { push: { branches: [main] } }
permissions: { contents: read }
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<full-commit-sha>
      - run: npm ci && npm test
      # build the image, push it, record its digest
  deploy:
    needs: build
    environment: production
    concurrency: production
    permissions: { contents: read, id-token: write }
    runs-on: ubuntu-latest
    steps:
      # assume a narrow cloud role with OIDC, then deploy the recorded digest
      - run: ./deploy.sh
```

The placeholders make this a sketch, not a working file. GitHub [recommends pinning actions](https://docs.github.com/en/actions/reference/security/secure-use) to a full commit SHA. With [OIDC](https://docs.github.com/en/actions/concepts/security/openid-connect), the job receives short-lived credentials; restrict the role's trust to your repository and environment. A production approval rule must be configured in the environment settings.

```hcl
# Not run
resource "aws_sqs_queue" "reminders" {
  name                       = "clinic-reminders"
  visibility_timeout_seconds = 90

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.reminders_dlq.arn
    maxReceiveCount     = 3
  })
}

resource "aws_sqs_queue" "reminders_dlq" {
  name = "clinic-reminders-dlq"
}
```

## 6. Failure scenario: the helpful hotfix

At night an engineer raises a limit in the console. It works. A week later a normal `apply` puts the old value back and the incident returns.

Response: allow emergency changes, but require the matching code change the same day, run scheduled drift detection, and alert on manual changes.

## 7. Trade-offs

| Choice | Gains | Pays |
|---|---|---|
| Infrastructure as code | review, history, rebuild | learning, state care |
| Manual approval | a pause for judgment | waiting; rubber-stamping |
| Automatic deployment | small frequent changes | needs strong tests and rollback |
| GitOps | drift correction, fewer CI credentials | another system |
| One large state | simple references | slow and large blast radius |

## 8. Production considerations

- The pipeline is production infrastructure: least privilege, protected branches, no secrets for untrusted pull requests.
- Keep artifacts long enough to roll back.
- Database migrations do not roll back with the image (Lesson 82).
- Measure lead time, deployment frequency, change failure rate and recovery time.
- Practice rebuilding an environment from code.

## 9. Common mistakes

1. Rebuilding for each environment.
2. `latest` in production.
3. Secrets in the repository, image or state without protection.
4. Applying without reading the plan.
5. Long-lived admin keys in CI.
6. Believing Git history protects data.

## 10. Exercises

No answers are given. Send yours for feedback.

**Level 1.** Classify ten settings of a project of yours as code, configuration, secret or flag.

**Level 2.** Extend the toy planner to support a `moved` mapping so a rename does not delete.

**Level 3.** Write a pipeline for a NestJS service with tests, image digest, staging and approved production.

**Level 4.** Design delivery for two regions. Cover state boundaries, promotion order, rollback and what happens if Git or the registry is unavailable.

## 11. System design questions

1. How would you let 20 teams deploy safely without giving them cloud administrator access?
2. What can and cannot be rolled back?
3. An attacker changes a popular CI action. What limits the damage?

## 12. Interview preparation

Walk the path of one change from commit to production and back. Name the artifact identity, who is allowed to do each step, how you notice failure and how you reverse it.

## 13. Key takeaways

- Build once, promote by digest.
- Configuration and secrets live outside the artifact.
- State is sensitive and essential.
- A plan is a proposal to read.
- Protect the pipeline like production.

## References

- [Terraform S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3)
- [Terraform: manage sensitive data](https://developer.hashicorp.com/terraform/language/manage-sensitive-data)
- [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use)
- [GitHub Actions OIDC](https://docs.github.com/en/actions/concepts/security/openid-connect)
- [OpenGitOps](https://opengitops.dev/)
- [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables)

**Source types:** Terraform, GitHub and Next.js behavior is vendor-specific and version-dependent; OpenGitOps is a community definition; the pipeline advice is convention and judgment; the lab was run; the YAML and HCL were not.

**Next:** Lesson 82 — Feature flags, rolling, blue-green, canary, rollbacks and data migrations.
