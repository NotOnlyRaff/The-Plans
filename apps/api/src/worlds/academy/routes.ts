import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";
import { worldRoute, worldTransaction } from "../http.js";
import * as analytics from "./analytics.js";
import { objectValue, optDate, optUuid, romeToday, uuidValue } from "./common.js";
import * as exams from "./exams.js";
import * as examlab from "./examlab.js";
import { applyImport, cancelImport, previewImport } from "./importer.js";
import * as knowledge from "./knowledge.js";
import * as learning from "./learning.js";
import * as library from "./library.js";
import * as review from "./review.js";
import * as sessions from "./sessions.js";
import * as subjects from "./subjects.js";
import * as timetable from "./timetable.js";

type Req = FastifyRequest<{ Params: Record<string, string>; Querystring: Record<string, string | undefined>; Body: unknown }>;
const P = "/world/academy";
const id = (value: string | undefined) => uuidValue(value);
const qid = (value: string | undefined) => optUuid(value);
const yes = (value: string | undefined) => value === "true";

export const academyBinaryRoutes = [/^\/world\/academy\/files$/u];

/**
 * Sprint 07 · THE ACADEMY routes. Reads use the pool; every write is one transaction (`worldTransaction`) through the
 * world's services, which reuse the canonical topics, resources, missions and Temporal Command calendar.
 */
export function registerAcademyRoutes(app: FastifyInstance, pool: Pool) {
  const get = (url: string, h: (r: Req) => Promise<unknown>) => worldRoute(app, "GET", P + url, async (r) => h(r as Req));
  const write = (method: "POST" | "PUT" | "PATCH" | "DELETE", url: string, h: (db: PoolClient, r: Req) => Promise<unknown>, status = 200) =>
    worldRoute(app, method, P + url, async (r, reply) => {
      const result = await worldTransaction(pool, (db) => h(db, r as Req));
      return reply.code(status).send(result ?? { ok: true });
    });

  // ── Front pages: frontispiece, index, career, planner ───────────────────
  get("/overview", async () => analytics.overview(pool));
  get("/profile", async () => subjects.profile(pool));
  write("PUT", "/profile", async (db, r) => { await subjects.updateProfile(db, r.body); return subjects.profile(db); });
  get("/periods", async () => ({ items: await subjects.listPeriods(pool) }));
  write("POST", "/periods", async (db, r) => ({ id: await subjects.createPeriod(db, r.body) }), 201);
  write("PUT", "/periods/:id", async (db, r) => subjects.updatePeriod(db, id(r.params.id), r.body));
  get("/career", async () => exams.career(pool));
  get("/planner", async (r) => analytics.planner(pool, r.query.from, r.query.to));
  get("/analytics", async (r) => analytics.analytics(pool, r.query.from, r.query.to, qid(r.query.subjectId)));
  get("/search", async (r) => ({ hits: await knowledge.search(pool, r.query.q, qid(r.query.subjectId)) }));

  // ── Chapters (subjects) and bookmarks ───────────────────────────────────
  get("/subjects", async (r) => ({ items: await subjects.listSubjects(pool, r.query.archived === "archived" ? "archived" : r.query.archived === "all" ? "all" : "active") }));
  get("/subjects/:id", async (r) => subjects.subjectDetail(pool, id(r.params.id)));
  write("POST", "/subjects", async (db, r) => ({ id: await subjects.createSubject(db, r.body) }), 201);
  write("POST", "/subjects/reorder", async (db, r) => subjects.reorderSubjects(db, r.body));
  write("PUT", "/subjects/:id", async (db, r) => { const sid = id(r.params.id); await subjects.updateSubject(db, sid, r.body); return subjects.subjectDetail(db, sid); });
  write("POST", "/subjects/:id/archive", async (db, r) => { const b = objectValue(r.body); await subjects.setSubjectArchived(db, id(r.params.id), b.archived !== false, typeof b.version === "number" ? b.version : undefined); });
  write("POST", "/subjects/:id/duplicate", async (db, r) => ({ id: await subjects.duplicateSubject(db, id(r.params.id), (d, input) => knowledge.createTopic(d, input)) }), 201);
  /** Permanent deletion: only archived chapters, with the title typed again (see subjects.deleteSubject). */
  write("POST", "/subjects/:id/delete", async (db, r) => subjects.deleteSubject(db, id(r.params.id), r.body));
  write("POST", "/subjects/:id/bookmark", async (db, r) => ({ id: await subjects.addBookmark(db, id(r.params.id), r.body) }), 201);
  get("/bookmarks", async () => ({ items: await subjects.listBookmarks(pool) }));
  write("POST", "/bookmarks/reorder", async (db, r) => subjects.reorderBookmarks(db, r.body));
  write("PUT", "/bookmarks/:id", async (db, r) => subjects.updateBookmark(db, id(r.params.id), r.body));
  write("DELETE", "/bookmarks/:id", async (db, r) => subjects.removeBookmark(db, id(r.params.id)));

  // ── Topics and official programs ────────────────────────────────────────
  get("/subjects/:id/topics", async (r) => ({ items: await knowledge.listTopics(pool, id(r.params.id), yes(r.query.archived)) }));
  get("/topics/:id", async (r) => knowledge.topicDetail(pool, id(r.params.id)));
  write("POST", "/topics", async (db, r) => { const b = objectValue(r.body); return { id: await knowledge.createTopic(db, { subjectId: b.subjectId, title: b.title, description: b.description, parentId: b.parentId }) }; }, 201);
  write("PUT", "/topics/:id", async (db, r) => { const tid = id(r.params.id); await knowledge.updateTopic(db, tid, r.body); return knowledge.topicDetail(db, tid); });
  write("POST", "/topics/:id/move", async (db, r) => knowledge.moveTopic(db, id(r.params.id), r.body));
  write("POST", "/topics/:id/archive", async (db, r) => knowledge.setTopicArchived(db, id(r.params.id), objectValue(r.body).archived !== false));
  write("POST", "/topics/:id/duplicate", async (db, r) => ({ id: await knowledge.duplicateTopic(db, id(r.params.id)) }), 201);
  get("/subjects/:id/curricula", async (r) => ({ items: await knowledge.listCurricula(pool, id(r.params.id)) }));
  write("POST", "/curricula", async (db, r) => ({ id: await knowledge.createCurriculum(db, r.body) }), 201);
  write("PUT", "/curricula/:id", async (db, r) => knowledge.updateCurriculum(db, id(r.params.id), r.body));
  write("POST", "/curricula/:id/topics", async (db, r) => knowledge.topicsFromCurriculum(db, id(r.params.id)));
  write("PUT", "/curriculum-items/:id", async (db, r) => knowledge.mapCurriculumItem(db, id(r.params.id), r.body));

  // ── Pages of knowledge, links ───────────────────────────────────────────
  get("/pages", async (r) => ({ items: await knowledge.listPages(pool, { subjectId: qid(r.query.subjectId), topicId: qid(r.query.topicId), archived: yes(r.query.archived) }) }));
  get("/pages/:id", async (r) => knowledge.pageDetail(pool, id(r.params.id)));
  write("POST", "/pages", async (db, r) => ({ id: await knowledge.createPage(db, r.body) }), 201);
  write("PUT", "/pages/:id", async (db, r) => { const pid = id(r.params.id); await knowledge.savePage(db, pid, r.body); return knowledge.pageDetail(db, pid); });
  write("POST", "/pages/:id/revisions/:revision/restore", async (db, r) => { const pid = id(r.params.id); await knowledge.restoreRevision(db, pid, id(r.params.revision), r.body); return knowledge.pageDetail(db, pid); });
  write("POST", "/pages/:id/archive", async (db, r) => knowledge.setPageArchived(db, id(r.params.id), objectValue(r.body).archived !== false));
  get("/links", async (r) => ({ items: await knowledge.listLinks(pool, r.query.kind === "page" ? "page" : "topic", id(r.query.id)) }));
  write("POST", "/links", async (db, r) => ({ id: await knowledge.createLink(db, r.body) }), 201);
  write("DELETE", "/links/:id", async (db, r) => knowledge.deleteLink(db, id(r.params.id)));

  // ── Library: files (local only) and resources ───────────────────────────
  const maxBytes = Number(process.env.PLAN_ATTACHMENT_MAX_BYTES || 25 * 1024 * 1024);
  worldRoute(app, "POST", `${P}/files`, async (request, reply) => reply.code(201).send(await library.storeFile(pool, request.body, request.headers["x-file-name"])), { bodyLimit: maxBytes });
  worldRoute(app, "GET", `${P}/files/:id`, async (request, reply) => {
    const row = await library.fileRow(pool, (request as Req).params.id!);
    return reply.headers({ "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600", "Content-Security-Policy": "sandbox", "Content-Disposition": "inline; filename*=UTF-8''" + encodeURIComponent(row.filename) })
      .type(row.mime).send(library.fileStream(row.storage_key));
  });
  write("DELETE", "/files/:id", async (db, r) => library.deleteFile(db, id(r.params.id)));
  get("/resources", async (r) => ({ items: await library.listResources(pool, { subjectId: qid(r.query.subjectId), topicId: qid(r.query.topicId), kind: r.query.kind || null, examId: qid(r.query.examId), q: r.query.q || null, archived: yes(r.query.archived) }) }));
  get("/resources/:id", async (r) => library.resourceDetail(pool, id(r.params.id)));
  write("POST", "/resources", async (db, r) => ({ id: await library.createResource(db, r.body) }), 201);
  write("PUT", "/resources/:id", async (db, r) => { const rid = id(r.params.id); await library.updateResource(db, rid, r.body); return library.resourceDetail(db, rid); });
  write("POST", "/resources/:id/archive", async (db, r) => library.setResourceArchived(db, id(r.params.id), objectValue(r.body).archived !== false));

  // ── Timetable (lessons are canonical calendar events, origin `academy`) ─
  get("/lesson-series", async (r) => ({ items: await timetable.listSeries(pool, qid(r.query.subjectId)) }));
  write("POST", "/lesson-series", async (db, r) => timetable.createSeries(db, r.body), 201);
  write("POST", "/lesson-series/:id/change", async (db, r) => timetable.changeSeries(db, id(r.params.id), r.body), 201);
  write("POST", "/lesson-series/:id/end", async (db, r) => timetable.endSeries(db, id(r.params.id), r.body));
  get("/lessons", async (r) => {
    const from = optDate(r.query.from) ?? romeToday();
    return { items: await timetable.listOccurrences(pool, from, optDate(r.query.to) ?? from, qid(r.query.subjectId), yes(r.query.retired)) };
  });
  write("PATCH", "/lessons/:id", async (db, r) => timetable.updateOccurrence(db, id(r.params.id), r.body));

  // ── Exams, sittings, attempts ───────────────────────────────────────────
  get("/exams", async (r) => ({ items: await exams.listExams(pool, qid(r.query.subjectId), yes(r.query.archived)) }));
  get("/exams/:id", async (r) => exams.examDetail(pool, id(r.params.id)));
  write("POST", "/exams", async (db, r) => ({ id: await exams.createExam(db, r.body) }), 201);
  write("PUT", "/exams/:id", async (db, r) => { const eid = id(r.params.id); await exams.updateExam(db, eid, r.body); return exams.examDetail(db, eid); });
  write("PUT", "/exams/:id/prerequisites", async (db, r) => exams.setPrerequisites(db, id(r.params.id), r.body));
  write("POST", "/exams/:id/sittings", async (db, r) => ({ id: await exams.createSitting(db, id(r.params.id), r.body) }), 201);
  write("PUT", "/sittings/:id", async (db, r) => exams.updateSitting(db, id(r.params.id), r.body));
  write("POST", "/sittings/:id/prep-plan", async (db, r) => exams.createPrepPlan(db, id(r.params.id), r.body), 201);
  write("POST", "/exams/:id/attempts", async (db, r) => ({ id: await exams.createAttempt(db, id(r.params.id), r.body) }), 201);
  write("PUT", "/exam-attempts/:id", async (db, r) => exams.updateAttempt(db, id(r.params.id), r.body));

  // ── Live Study sessions ─────────────────────────────────────────────────
  get("/sessions", async (r) => ({ items: await sessions.listSessions(pool, { from: optDate(r.query.from), to: optDate(r.query.to), status: r.query.status || null, subjectId: qid(r.query.subjectId) }) }));
  get("/sessions/live", async () => ({ session: await sessions.liveSession(pool) }));
  get("/sessions/:id", async (r) => sessions.sessionDetail(pool, id(r.params.id)));
  write("POST", "/sessions", async (db, r) => { const sid = await sessions.createSession(db, r.body); return sessions.sessionDetail(db, sid); }, 201);
  write("PUT", "/sessions/:id/plan", async (db, r) => { const sid = id(r.params.id); await sessions.updatePlan(db, sid, r.body); return sessions.sessionDetail(db, sid); });
  write("PUT", "/sessions/:id/record", async (db, r) => { const sid = id(r.params.id); await sessions.updateRecord(db, sid, r.body); return sessions.sessionDetail(db, sid); });
  write("POST", "/sessions/:id/transition", async (db, r) => { const sid = id(r.params.id); await sessions.transition(db, sid, r.body); return sessions.sessionDetail(db, sid); });

  // ── Exercise Bank, attempts, Error Journal ──────────────────────────────
  get("/exercises", async (r) => ({ items: await learning.listExercises(pool, { subjectId: qid(r.query.subjectId), topicId: qid(r.query.topicId), archived: yes(r.query.archived) }) }));
  get("/exercises/:id", async (r) => learning.exerciseDetail(pool, id(r.params.id)));
  write("POST", "/exercises", async (db, r) => ({ id: await learning.createExercise(db, r.body) }), 201);
  write("PUT", "/exercises/:id", async (db, r) => { const eid = id(r.params.id); await learning.updateExercise(db, eid, r.body); return learning.exerciseDetail(db, eid); });
  write("POST", "/exercises/:id/attempts", async (db, r) => learning.createAttempt(db, id(r.params.id), r.body), 201);
  write("PUT", "/exercise-attempts/:id", async (db, r) => learning.evaluateAttempt(db, id(r.params.id), r.body));
  get("/errors", async (r) => ({ items: await learning.listErrors(pool, { subjectId: qid(r.query.subjectId), topicId: qid(r.query.topicId), status: r.query.status || null, exerciseId: qid(r.query.exerciseId) }) }));
  write("POST", "/errors", async (db, r) => ({ id: await learning.createError(db, r.body) }), 201);
  write("PUT", "/errors/:id", async (db, r) => learning.updateError(db, id(r.params.id), r.body));

  // ── Flashcards and spaced review ────────────────────────────────────────
  get("/flashcards", async (r) => ({ items: await review.listFlashcards(pool, { subjectId: qid(r.query.subjectId), topicId: qid(r.query.topicId), pageId: qid(r.query.pageId), archived: yes(r.query.archived) }) }));
  /** Cards due today (Europe/Rome) or earlier, spaced and not suspended: the review queue. */
  get("/review/due", async (r) => ({ today: romeToday(), items: await review.listFlashcards(pool, { subjectId: qid(r.query.subjectId), due: romeToday(), limit: 200 }) }));
  get("/flashcards/:id", async (r) => review.flashcardDetail(pool, id(r.params.id)));
  write("POST", "/flashcards", async (db, r) => ({ id: await review.createFlashcard(db, r.body) }), 201);
  write("PUT", "/flashcards/:id", async (db, r) => { const fid = id(r.params.id); await review.updateFlashcard(db, fid, r.body); return review.flashcardDetail(db, fid); });
  write("POST", "/flashcards/:id/review", async (db, r) => review.review(db, id(r.params.id), r.body));
  write("POST", "/flashcards/:id/adjust", async (db, r) => { const fid = id(r.params.id); await review.adjust(db, fid, r.body); return review.flashcardDetail(db, fid); });

  // ── Exam Lab ────────────────────────────────────────────────────────────
  get("/questions", async (r) => ({ items: await examlab.listQuestions(pool, { subjectId: qid(r.query.subjectId), topicId: qid(r.query.topicId), examId: qid(r.query.examId), provenance: r.query.provenance || null, archived: yes(r.query.archived) }) }));
  write("POST", "/questions", async (db, r) => ({ id: await examlab.createQuestion(db, r.body) }), 201);
  write("PUT", "/questions/:id", async (db, r) => examlab.updateQuestion(db, id(r.params.id), r.body));
  get("/assessments", async (r) => ({ items: await examlab.listAssessments(pool, qid(r.query.subjectId)) }));
  write("POST", "/assessments", async (db, r) => ({ id: await examlab.createAssessment(db, r.body) }), 201);
  write("POST", "/assessments/:id/runs", async (db, r) => { const run = await examlab.startRun(db, id(r.params.id)); return examlab.runDetail(db, run); }, 201);
  get("/runs/:id", async (r) => examlab.runDetail(pool, id(r.params.id)));
  write("PUT", "/runs/:id/answers", async (db, r) => examlab.answer(db, id(r.params.id), r.body));
  write("POST", "/runs/:id/submit", async (db, r) => { const rid = id(r.params.id); await examlab.submit(db, rid, r.body); return examlab.runDetail(db, rid); });
  write("POST", "/runs/:id/evaluate", async (db, r) => { const rid = id(r.params.id); await examlab.evaluate(db, rid, r.body); return examlab.runDetail(db, rid); });

  // ── Imports (preview → apply), local text only ──────────────────────────
  const importLimit = 30 * 1024 * 1024;
  worldRoute(app, "POST", `${P}/import/preview`, async (r) => previewImport(pool, r.body), { bodyLimit: importLimit });
  worldRoute(app, "POST", `${P}/import/:run/apply`, async (r) => applyImport(pool, id((r as Req).params.run), r.body), { bodyLimit: importLimit });
  write("POST", "/import/:run/cancel", async (db, r) => cancelImport(db, id(r.params.run)));
}


