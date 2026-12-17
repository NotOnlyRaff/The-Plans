import type { ReactNode } from "react";
import type { AcademyExam, AcademyOverview, AcademyPlanner, AcademySubject } from "@the-plan/contracts/world-academy";

/** Sprint 07 · what every spread of the book receives and returns. */
export interface Ctx {
  overview: AcademyOverview;
  subjects: AcademySubject[];
  planner: { data?: AcademyPlanner; error?: string };
  exams: { data?: { items: AcademyExam[] }; error?: string };
  query: URLSearchParams;
  /** Book route (sub-path after `#/mondo/academy/` plus query) to come back to from the Study Mode. */
  route: string;
}

export interface Spread {
  left: ReactNode;
  right: ReactNode;
  heads?: [string, string];
}
