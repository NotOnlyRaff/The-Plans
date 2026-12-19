import type { BodyDraftExercise, BodyDraftView as BodyDraft } from "@the-plan/contracts/world-body";

/**
 * Sprint 09.5.A · la bozza di THE BODY letta come una scheda vera: giorni, sedute, esercizi con serie e ripetizioni, gli esiti
 * dei nomi chiesti (trovati, da scegliere, non nel catalogo) e l'eventuale missione collegata. Solo presentazione: i dati
 * vengono dal server (`world.body`), nessun calcolo qui.
 */
export function BodyDraftView({ body, headingId }: { body: BodyDraft; headingId: string }) {
  const ambiguous = body.requests.filter((request) => request.status === "ambiguous");
  const missing = body.requests.filter((request) => request.status === "missing");
  const found = body.requests.filter((request) => request.status === "found").length;
  return <div className="jv-body" aria-describedby={headingId}>
    {body.programs.map((program, index) => <section key={index} className="jv-body__program" aria-label={`Scheda ${program.title}`}>
      <p className="jv-body__meta">
        <span>{program.kindLabel}</span>
        <span>{program.sessionCount === 1 ? "1 seduta" : `${program.sessionCount} sedute`}</span>
        <span>{program.exerciseCount === 1 ? "1 esercizio" : `${program.exerciseCount} esercizi`}</span>
      </p>
      {program.groups.map((group, g) => <div key={g} className="jv-body__group">
        {group.label && <p className="jv-body__group-label">{group.label}</p>}
        <ol className="jv-body__days">
          {group.days.map((day, d) => <li key={d} className="jv-body__day">
            <h5 className="jv-body__day-title">{day.weekdayLabel ?? day.label}{day.weekdayLabel && day.label !== day.weekdayLabel ? <small> · {day.label}</small> : null}</h5>
            {day.sessions.map((session, s) => <div key={s} className="jv-body__session">
              {(day.sessions.length > 1 || session.title !== day.label) && <p className="jv-body__session-title">{session.title}</p>}
              {session.blocks.map((block, b) => <div key={b}>
                {block.label && session.blocks.length > 1 && <p className="jv-body__block">{block.label}</p>}
                <ExerciseList items={block.exercises} />
              </div>)}
            </div>)}
          </li>)}
        </ol>
      </div>)}
      {program.mission && <div className="jv-body__mission" role="note">
        <p className="jv-body__mission-title">Missione collegata · «{program.mission.title}»</p>
        <p>{program.mission.schedule}</p>
        {program.mission.layout === "single"
          ? <p className="jv-body__hint">Ogni seduta avrà {program.mission.series[0]?.steps.length ?? 0} passi (gli esercizi) e il proprio progresso. Una seduta parziale resta nello storico, la successiva riparte da 0.</p>
          : <ul className="jv-body__series">{program.mission.series.map((series, s) => <li key={s}>{series.title} · {series.weekdays}: {series.steps.length === 1 ? "1 passo" : `${series.steps.length} passi`}</li>)}</ul>}
      </div>}
    </section>)}

    {body.sessions.map((session, index) => <section key={`s${index}`} className="jv-body__program" aria-label={`Sessione ${session.title}`}>
      <p className="jv-body__meta"><span>Sessione libera</span>{session.plannedFor && <span>{dateText(session.plannedFor)}</span>}</p>
      <ExerciseList items={session.exercises} />
    </section>)}

    {body.plans.length > 0 && <ul className="jv-world__lines" aria-label="Sessioni da pianificare">
      {body.plans.map((plan, index) => <li key={index}>Pianifica «{plan.programTitle}» · {plan.path}{plan.plannedFor ? ` il ${dateText(plan.plannedFor)}` : ""}</li>)}
    </ul>}

    {body.newExercises.length > 0 && <div className="jv-body__new" role="note">
      <p>Nuovi esercizi personali</p>
      <ul>{body.newExercises.map((exercise) => <li key={exercise.ref}>{exercise.nameIt}</li>)}</ul>
    </div>}

    {found > 0 && (ambiguous.length > 0 || missing.length > 0) && <p className="jv-body__found">{found === 1 ? "1 esercizio trovato" : `${found} esercizi trovati`} nel catalogo.</p>}

    {ambiguous.length > 0 && <div className="jv-world__missing jv-body__choose" role="note">
      <p>Da scegliere</p>
      <ul>{ambiguous.map((request) => <li key={request.name}>«{request.name}»{request.candidates.length ? `: ${request.candidates.map((c) => c.nameIt).join(" oppure ")}` : ""}</li>)}</ul>
      <small>Non sono nella scheda. Scrivi a JARVIS quale vuoi e la bozza si aggiorna.</small>
    </div>}
    {missing.length > 0 && <div className="jv-world__missing" role="note">
      <p>Non nel catalogo</p>
      <ul>{missing.map((request) => <li key={request.name}>{request.name}</li>)}</ul>
      <small>Non sono nella scheda. Puoi chiedere a JARVIS di aggiungerli come esercizi personali.</small>
    </div>}
  </div>;
}

function ExerciseList({ items }: { items: BodyDraftExercise[] }) {
  if (!items.length) return <p className="jv-body__empty">Nessun esercizio trovato per questa seduta.</p>;
  return <ol className="jv-body__exercises">
    {items.map((item, index) => <li key={`${item.exerciseId}-${index}`}>
      <span className="jv-body__name">{item.name}{item.isNew && <em className="jv-body__badge">nuovo</em>}</span>
      {item.prescription && <span className="jv-body__dose">{item.prescription}</span>}
    </li>)}
  </ol>;
}

function dateText(date: string) {
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
}
