/**
 * Sprint 07 · THE ACADEMY contracts (`@the-plan/contracts/world-academy`). Routes live under `/world/academy`.
 * Errors follow the world convention: 400 `message`, 404, 409 `{ code: "VERSION", current }`, 413/415 for files.
 * Writes carry `expectedVersion` (or `version`); every record exposes its integer `version`.
 */

export type AcademySubjectKind = "subject" | "topic" | "course" | "path" | "language" | "collection";
export type AcademyModuleKey = "intro" | "program" | "notes" | "library" | "exercises" | "exams" | "review" | "sessions" | "progress";
export type BookmarkMaterial = "ribbon" | "card" | "leather";
export type LearningState = "to_study" | "studying" | "read" | "understood" | "applied" | "to_review" | "verified";
export type DateCertainty = "confirmed" | "provisional" | "estimated" | "unknown";

// ── Block format ────────────────────────────────────────────────────────────
export type CalloutVariant = "definition" | "theorem" | "proof" | "example" | "question" | "remark" | "annotation" | "note" | "warning";
export type CodeLanguage = "plain" | "c" | "cpp" | "java" | "python" | "javascript" | "typescript" | "sql" | "bash" | "json" | "haskell" | "pseudocode";
export type AcademyBlock =
  | { id: string; type: "paragraph"; text: string }
  | { id: string; type: "heading"; text: string; level: 1 | 2 | 3 }
  | { id: string; type: "list"; items: string[]; ordered: boolean }
  | { id: string; type: "checklist"; items: { text: string; done: boolean }[] }
  | { id: string; type: "quote"; text: string; cite: string }
  | { id: string; type: "table"; rows: string[][]; header: boolean }
  | { id: string; type: "image"; fileId: string; caption: string; alt: string }
  | { id: string; type: "math"; tex: string }
  | { id: string; type: "code"; language: CodeLanguage; code: string }
  | { id: string; type: "callout"; variant: CalloutVariant; title: string; text: string }
  | { id: string; type: "attachment"; resourceId: string; label: string; pages: string }
  | { id: string; type: "divider" };
export interface AcademyDocument { format: "academy-blocks/1"; blocks: AcademyBlock[] }

// ── Profile, periods, career ────────────────────────────────────────────────
export interface AcademyProfile {
  displayName: string; subtitle: string; motto: string; university: string; degreeCourse: string; degreeClass: string;
  academicYear: string; courseYear: number | null; enrollmentStatus: "unspecified" | "enrolled" | "part_time" | "suspended" | "graduated" | "withdrawn";
  plannedCredits: number | null; adminNotes: string; contacts: string; goalId: string | null; version: number;
}
export interface AcademyPeriod { id: string; label: string; kind: "academic_year" | "semester" | "term" | "custom"; academicYear: string; startsOn: string | null; endsOn: string | null; archivedAt: string | null; version: number }

export interface AcademyCareerExam {
  examId: string; subjectId: string; subjectTitle: string; title: string; credits: number | null; grading: "grade30" | "pass_fail";
  status: "passed" | "pending" | "planned";
  result: { attemptId: string; on: string; grade: number | null; honors: boolean; source: "official" | "reported" } | null;
  attempts: number; prerequisites: { examId: string; title: string; satisfied: boolean; sourceNote: string }[];
}
export interface AcademyCareer {
  profile: AcademyProfile;
  exams: AcademyCareerExam[];
  /** Every figure says what it counts; missing values are reported, never invented. */
  totals: {
    plannedCredits: number | null; creditsFromExams: number; creditsPassed: number; creditsPassedOfficial: number;
    examsPassed: number; examsPending: number; examsWithoutCredits: number;
    /** Arithmetic and credit-weighted mean of passed graded exams (honors = 30), null without grades. */
    mean: number | null; weightedMean: number | null; gradedCount: number; criteria: string;
  };
}

// ── Subjects and bookmarks ──────────────────────────────────────────────────
export interface AcademyBookmark { id: string; subjectId: string; label: string; color: string; material: BookmarkMaterial; groupLabel: string; position: number; visible: boolean; version: number }
export interface AcademyModule { key: AcademyModuleKey; visible: boolean }
export interface AcademySubject {
  id: string; title: string; kind: AcademySubjectKind; description: string; color: string; symbol: string; teacher: string;
  periodId: string | null; credits: number | null; objective: string; goalId: string | null; modules: AcademyModule[];
  status: "active" | "paused" | "completed"; position: number; origin: string; version: number; archivedAt: string | null;
  createdAt: string; updatedAt: string; bookmark: AcademyBookmark | null;
  counts: { topics: number; pages: number; resources: number; exercises: number; flashcards: number; exams: number };
}

// ── Knowledge ───────────────────────────────────────────────────────────────
export interface AcademyTopic {
  id: string; subjectId: string; parentId: string | null; title: string; description: string; position: number;
  learningState: LearningState | null; stateUpdatedAt: string | null; archivedAt: string | null; updatedAt: string; version: number;
  counts: { pages: number; resources: number; exercises: number; flashcards: number; missions: number };
}
export interface AcademyCurriculumItem { id: string; parentId: string | null; position: number; title: string; notes: string; topicId: string | null }
export interface AcademyCurriculum {
  id: string; subjectId: string; title: string; academicYear: string; sourceLabel: string; sourceUrl: string | null; versionLabel: string;
  notes: string; status: "current" | "superseded"; version: number; items: AcademyCurriculumItem[];
  /** Coverage of the official program: items mapped to a personal topic, and how many of those have a documented state. */
  coverage: { items: number; mapped: number; withState: number; definition: string };
}
export interface AcademyPageSummary { id: string; subjectId: string; title: string; kind: string; provenance: string; position: number; topicIds: string[]; version: number; archivedAt: string | null; updatedAt: string; excerpt: string }
export interface AcademyPage extends AcademyPageSummary { sourceLabel: string; document: AcademyDocument; links: AcademyLink[]; revisions: { id: string; pageVersion: number; createdAt: string }[] }
export interface AcademyLink { id: string; fromKind: "topic" | "page"; fromId: string; toKind: string; toId: string; title: string; note: string }
export interface AcademySearchHit { kind: "subject" | "topic" | "page" | "resource" | "exercise" | "flashcard" | "question"; id: string; subjectId: string | null; title: string; snippet: string }

// ── Library ─────────────────────────────────────────────────────────────────
export interface AcademyFile { id: string; filename: string; mime: "application/pdf" | "image/png" | "image/jpeg"; size: number; width: number | null; height: number | null }
export interface AcademyResource {
  id: string; subjectId: string | null; title: string; kind: string; author: string; publisher: string; year: number | null; url: string | null;
  identifier: string; description: string; notes: string; provenance: string; consultState: "to_read" | "reading" | "read" | "reference";
  file: AcademyFile | null; topics: { topicId: string; pages: string }[]; examId: string | null; heldOn: string | null; heldCertainty: DateCertainty;
  archivedAt: string | null; version: number;
}

// ── Timetable ───────────────────────────────────────────────────────────────
export interface AcademyLessonSeries {
  id: string; subjectId: string; kind: "lesson" | "lab" | "exercise_class" | "office_hours" | "seminar"; teacher: string; room: string; location: string;
  onlineUrl: string | null; weekday: number; startsTime: string; endsTime: string; validFrom: string; validTo: string; periodId: string | null;
  previousId: string | null; notes: string; status: "active" | "closed" | "suspended"; version: number;
}
export interface AcademyLessonOccurrence {
  id: string; seriesId: string; subjectId: string; subjectTitle: string; kind: AcademyLessonSeries["kind"]; onDate: string; startsAt: string | null; endsAt: string | null;
  status: "scheduled" | "moved" | "cancelled" | "retired"; attendance: "attended" | "missed" | "partial" | null; calendarEventId: string | null; room: string; version: number;
}

// ── Exams ───────────────────────────────────────────────────────────────────
export interface AcademySitting {
  id: string; examId: string; onDate: string | null; startsAt: string | null; endsAt: string | null; certainty: DateCertainty; mode: string; location: string;
  bookingDeadline: string | null; status: "scheduled" | "changed" | "cancelled" | "held"; booking: "none" | "planned" | "booked" | "cancelled";
  calendarEventId: string | null; prepTaskId: string | null; notes: string; version: number;
}
export interface AcademyExamAttempt { id: string; examId: string; sittingId: string | null; attemptedOn: string; outcome: "pending" | "passed" | "failed" | "withdrawn" | "absent" | "declined"; grade: number | null; honors: boolean; source: "official" | "reported"; notes: string; version: number }
export interface AcademyExam {
  id: string; subjectId: string; title: string; mode: string; grading: "grade30" | "pass_fail"; credits: number | null; curriculumId: string | null;
  milestoneId: string | null; info: string; prepGoals: string; version: number; archivedAt: string | null;
  sittings: AcademySitting[]; attempts: AcademyExamAttempt[]; prerequisites: { examId: string; title: string; sourceNote: string }[];
}

// ── Study sessions ──────────────────────────────────────────────────────────
export type StudySessionStatus = "planned" | "running" | "paused" | "completed" | "abandoned" | "cancelled";
export interface AcademyStudySession {
  id: string; subjectId: string | null; subjectTitle: string | null; topicId: string | null; topicTitle: string | null; pageId: string | null; sittingId: string | null; taskId: string | null;
  kind: "study" | "review" | "exercises" | "reading" | "exam_prep" | "other"; goal: string;
  plannedStart: string | null; plannedDate: string | null; plannedMinutes: number | null; calendarEventId: string | null;
  status: StudySessionStatus; startedAt: string | null; runningSince: string | null; pausedSince: string | null;
  activeSeconds: number; pausedSeconds: number; timer: boolean; endedAt: string | null;
  outcome: string; notes: string; doubts: string; nextSteps: string; materials: { kind: string; id: string; title: string }[];
  origin: string; actor: string; version: number; serverNow: string;
}

// ── Learning engine ─────────────────────────────────────────────────────────
export interface AcademyAnswerKey { type: "exact" | "numeric"; value: string; tolerance?: number }
export interface AcademyExercise {
  id: string; subjectId: string; topicId: string | null; title: string; kind: "math" | "theory" | "programming" | "text" | "other"; difficulty: number | null;
  sourceKind: "official" | "teacher" | "past_exam" | "book" | "personal" | "generated"; sourceLabel: string;
  prompt: AcademyDocument; hints: AcademyDocument; solution: AcademyDocument; explanation: AcademyDocument; answerKey: AcademyAnswerKey | null;
  version: number; archivedAt: string | null; attempts: AcademyExerciseAttempt[];
}
export interface AcademyExerciseAttempt {
  id: string; exerciseId: string; exerciseVersion: number; solutionSnapshot: AcademyDocument; sessionId: string | null; attemptedAt: string; answer: string;
  durationSeconds: number | null; outcome: "unassessed" | "correct" | "partial" | "wrong"; evaluationSource: "none" | "self" | "manual" | "deterministic" | "jarvis";
  correction: string; notes: string; solutionViewed: boolean; version: number;
}
export interface AcademyError {
  id: string; subjectId: string; topicId: string | null; exerciseId: string | null; attemptId: string | null; pageId: string | null; resourceId: string | null;
  sessionId: string | null; questionId: string | null; description: string; correction: string;
  cause: "unknown" | "concept" | "method" | "calculation" | "reading" | "memory" | "distraction" | "other"; concept: string; status: "open" | "reviewing" | "resolved";
  version: number; createdAt: string; updatedAt: string;
}
export type ReviewGrade = "again" | "hard" | "good" | "easy";
export interface AcademyFlashcard {
  id: string; subjectId: string; topicId: string | null; pageId: string | null; front: string; back: string; source: string; notes: string;
  spaced: boolean; box: number; dueOn: string | null; suspended: boolean; origin: string; version: number; archivedAt: string | null; reviews?: AcademyReview[];
}
export interface AcademyReview { id: string; kind: "review" | "reschedule" | "suspend" | "resume" | "reset"; reviewedAt: string; reviewedOn: string; grade: ReviewGrade | null; boxBefore: number; boxAfter: number; dueBefore: string | null; dueAfter: string | null }

// ── Exam Lab ────────────────────────────────────────────────────────────────
export interface AcademyQuestion {
  id: string; subjectId: string; topicId: string | null; examId: string | null; kind: "theory" | "practice"; format: "open" | "oral" | "written" | "multiple_choice";
  prompt: string; choices: { options: string[]; correct: number } | null; answer: string;
  provenance: "real_exam" | "teacher" | "user" | "generated"; provenanceNote: string; collectedOn: string | null; version: number; archivedAt: string | null;
}
export interface AcademyAssessmentItem { kind: "question" | "exercise"; id: string }
export interface AcademyAssessment { id: string; subjectId: string; examId: string | null; title: string; items: AcademyAssessmentItem[]; durationMinutes: number | null; version: number; archivedAt: string | null; runs: AcademyAssessmentRunSummary[] }
export interface AcademyAssessmentRunSummary { id: string; status: "running" | "submitted" | "reviewed"; startedAt: string; endedAt: string | null; evaluated: number; correct: number; total: number }
export interface AcademyRunItem {
  kind: "question" | "exercise"; id: string; title: string; prompt: string; format: string; options: string[] | null;
  /** Frozen at run start; revealed only after submission. */
  solution: string | null; deterministic: boolean;
}
export interface AcademyRunAnswer { answer: string; outcome: "unassessed" | "correct" | "partial" | "wrong"; evaluationSource: "none" | "self" | "manual" | "deterministic"; note: string }
export interface AcademyAssessmentRun { id: string; assessmentId: string; status: "running" | "submitted" | "reviewed"; startedAt: string; endedAt: string | null; durationMinutes: number | null; items: AcademyRunItem[]; answers: AcademyRunAnswer[]; reflection: string; version: number; serverNow: string }

// ── Overviews and history ───────────────────────────────────────────────────
export interface AcademyOverview {
  profile: AcademyProfile;
  subjects: AcademySubject[];
  activeSubjects: number;
  upcomingSittings: (AcademySitting & { examTitle: string; subjectId: string; subjectTitle: string })[];
  weekSessions: { planned: number; completed: number };
  recentPages: { id: string; subjectId: string; title: string; updatedAt: string }[];
  dueFlashcards: number;
  liveSession: AcademyStudySession | null;
  book: { chapters: number; pages: number; leaves: number };
}
export interface AcademyPlanner {
  from: string; to: string;
  sessions: AcademyStudySession[];
  lessons: AcademyLessonOccurrence[];
  sittings: (AcademySitting & { examTitle: string; subjectId: string; subjectTitle: string })[];
  dueFlashcards: { subjectId: string; subjectTitle: string; count: number }[];
  missions: { id: string; title: string; status: string; dueOn: string | null; topicId: string | null }[];
  subjectsWithoutSessions: { id: string; title: string }[];
  /** Planned minutes of study sessions vs minutes really recorded (active timer), in the period. */
  minutes: { planned: number; recorded: number };
  conflicts: { first: string; second: string }[];
}
export interface AcademyAnalytics {
  from: string; to: string; subjectId: string | null;
  sessions: { completed: number; abandoned: number; plannedOnly: number; activeSeconds: number; pausedSeconds: number; plannedMinutes: number };
  byDay: { day: string; activeSeconds: number; sessions: number }[];
  bySubject: { subjectId: string; title: string; activeSeconds: number; sessions: number }[];
  topics: { studied: number; withState: Record<string, number>; total: number };
  exercises: { attempts: number; byOutcome: Record<string, number>; bySource: Record<string, number> };
  errors: { open: number; reviewing: number; resolved: number };
  flashcards: { reviews: number; byGrade: Record<string, number>; cards: number };
  exams: { attempts: number; passed: number; creditsPassed: number; grades: { examTitle: string; grade: number | null; honors: boolean; on: string; source: string }[] };
  /** Explicit labels for the nature of each figure. */
  notes: string[];
}

export interface AcademyImportPreview {
  runId: string; format: "markdown" | "csv" | "notion";
  items: { externalId: string; entity: string; title: string; action: "create" | "update" | "unchanged"; parent: string | null; warnings: string[] }[];
  unsupported: string[]; warnings: string[];
}
