import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createLearningAndTeachingSlice,
} from "../../src/domain/index.mjs";

// Item 69: a lesson plan had no revision, so publishing it again silently
// replaced whatever was there, including another teacher's edit.

async function build(dbPath = ":memory:") {
  const decide = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide, requireVerifiedIdentity: false });
  return createLearningAndTeachingSlice({ dbPath, sharedServices, dataBoundary: platform.dataBoundary });
}

const ctx = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:educator-01" };
const ctx2 = { ...ctx, actor_ref: "actor:educator-02" };
const lesson = { lesson_id: "les-1", course_code: "BIO-101", title: "Cells" };

test("changing a lesson plan names the revision it changes", async () => {
  const slice = await build();
  assert.equal((await slice.publishLessonPlan({ context: ctx, lesson })).revision, 1);
  await assert.rejects(slice.publishLessonPlan({ context: ctx2, lesson: { ...lesson, title: "Overwrite" } }), /LESSON_PLAN_REVISION_CONFLICT/);
  assert.equal((await slice.publishLessonPlan({ context: ctx2, lesson: { ...lesson, title: "Cells v2", expected_revision: 1 } })).revision, 2);
  await assert.rejects(slice.publishLessonPlan({ context: ctx, lesson: { ...lesson, title: "Stale", expected_revision: 1 } }), /LESSON_PLAN_REVISION_CONFLICT/);
});

test("two concurrent edits at the same revision: one lands", async () => {
  const slice = await build();
  await slice.publishLessonPlan({ context: ctx, lesson });
  const results = await Promise.allSettled([
    slice.publishLessonPlan({ context: ctx, lesson: { ...lesson, title: "A", expected_revision: 1 } }),
    slice.publishLessonPlan({ context: ctx2, lesson: { ...lesson, title: "B", expected_revision: 1 } }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(String(results.find((r) => r.status === "rejected").reason), /LESSON_PLAN_REVISION_CONFLICT/);
});

test("plans stored before revisions existed are migrated as revision 1", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-lesson-"));
  const dbPath = path.join(dir, "legacy.sqlite");
  const legacy = new DatabaseSync(dbPath);
  legacy.exec(`CREATE TABLE teaching_lesson_plans (
    lesson_id TEXT NOT NULL, tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, unit_id TEXT, course_code TEXT NOT NULL,
    title TEXT NOT NULL, objectives_json TEXT NOT NULL, resource_refs_json TEXT NOT NULL, sync_status TEXT NOT NULL,
    created_by TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (tenant_id, institution_id, lesson_id))`);
  legacy.prepare("INSERT INTO teaching_lesson_plans VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run("les-1", "t-1", "inst-1", null, "BIO-101", "Cells", "[]", "[]", "ACCEPTED", "actor:educator-01", "2026-09-01T00:00:00Z");
  legacy.close();
  const slice = await build(dbPath);
  await assert.rejects(slice.publishLessonPlan({ context: ctx, lesson: { ...lesson, title: "Overwrite" } }), /LESSON_PLAN_REVISION_CONFLICT/);
  assert.equal((await slice.publishLessonPlan({ context: ctx, lesson: { ...lesson, title: "Cells v2", expected_revision: 1 } })).revision, 2);
});
