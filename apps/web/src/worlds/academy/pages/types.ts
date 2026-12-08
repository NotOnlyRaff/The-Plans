import type { ReactNode } from "react";
import type { AcademyOverview, AcademySubject } from "@the-plan/contracts/world-academy";

/** Sprint 07 · what every spread of the book receives and returns. */
export interface Ctx {
  overview: AcademyOverview;
  subjects: AcademySubject[];
  query: URLSearchParams;
  /** Book route (sub-path after `#/mondo/academy/` plus query) to come back to from the Study Mode. */
  route: string;
}

export interface Spread {
  left: ReactNode;
  right: ReactNode;
  heads?: [string, string];
}
