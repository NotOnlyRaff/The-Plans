import { lazy, Suspense, type ComponentProps } from "react";

const BriefcaseFinance = lazy(() => import("./BriefcaseFinance").then((module) => ({ default: module.BriefcaseFinance })));

export function FinanceView(props: ComponentProps<typeof BriefcaseFinance>) {
  return <Suspense fallback={<p role="status">Apertura del registro economico…</p>}><BriefcaseFinance {...props} /></Suspense>;
}
