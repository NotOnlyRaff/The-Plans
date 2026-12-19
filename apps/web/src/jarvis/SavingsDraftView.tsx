import type { SavingsDraftItem, SavingsDraftView as Draft } from "@the-plan/contracts/savings";
import { dayLabel, euro } from "../savings/format";

/** Sprint 09.5.B · bozza di un versamento nella chat: missione, importo, data, saldo prima e dopo, percentuale. */
const names: Record<SavingsDraftItem["op"], string> = {
  deposit: "Versamento", withdraw: "Prelievo", correct: "Correzione", create: "Nuova cifra obiettivo", createMission: "Nuova missione di risparmio",
};

export function SavingsDraftView({ draft }: { draft: Draft }) {
  return <ul className="jv-savings" aria-label="Che cosa verrà salvato">{draft.items.map((item, index) => {
    const goal = item.op === "create" || item.op === "createMission";
    return <li key={index}>
      <p className="jv-savings__what"><span>{names[item.op]}</span>
        <strong>{goal ? euro(item.targetCents!) : item.op === "correct" && item.previousCents !== item.cents ? `da ${euro(item.previousCents!)} a ${euro(item.cents!)}` : euro(item.cents!)}</strong></p>
      <dl>
        <div><dt>Missione</dt><dd>{item.title}</dd></div>
        {goal ? <>
          {item.due && <div><dt>Entro il</dt><dd>{dayLabel(item.due)}</dd></div>}
          <div><dt>Già messi da parte</dt><dd>{euro(item.beforeCents)}</dd></div>
        </> : <>
          <div><dt>Data</dt><dd>{item.previousDay && item.previousDay !== item.day ? `dal ${dayLabel(item.previousDay)} al ${dayLabel(item.day!)}` : dayLabel(item.day!)}</dd></div>
          <div><dt>Saldo</dt><dd>da {euro(item.beforeCents)} a {euro(item.afterCents)}{item.targetCents !== null && ` di ${euro(item.targetCents)} · ${item.percent}%`}</dd></div>
          {item.note && <div><dt>Nota</dt><dd>{item.note}</dd></div>}
        </>}
      </dl>
    </li>;
  })}</ul>;
}
