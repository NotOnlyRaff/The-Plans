export interface Principle {
  id: string;
  number: string;
  title: string;
  text: string;
  excerpts: readonly { id: string; text: string }[];
}

export const principles: readonly Principle[] = [
  {
    id: "equilibrio",
    number: "III",
    title: "Equilibrio",
    text: `L'equilibrio non riguarda soltanto il modo in cui agisco, ma anche il modo in cui percepisco, interpreto e vivo ciò che mi circonda.

Devo imparare ad attribuire alle parole, ai gesti, agli eventi e ai miei stessi pensieri il peso che meritano, senza ingigantirli né sminuirli.

Non tutto ciò che arriva dall'esterno deve influenzarmi. Non tutto ciò che penso rappresenta la realtà. Non tutto ciò che provo richiede una reazione.

Devo imparare a distinguere ciò che merita attenzione da ciò che posso semplicemente lasciar andare, accettando che alcune domande possano anche rimanere senza risposta.

L'equilibrio non significa controllare tutto. Significa anche sapere quando smettere di analizzare, interpretare e cercare spiegazioni, concedendomi la libertà di vivere.`,
    excerpts: [
      { id: "pensiero", text: "Non tutto ciò che penso rappresenta la realtà." },
      { id: "influenza", text: "Non tutto ciò che arriva dall'esterno deve influenzarmi." },
      { id: "reazione", text: "Non tutto ciò che provo richiede una reazione." },
      { id: "controllo", text: "L'equilibrio non significa controllare tutto." },
      { id: "percezione", text: "L'equilibrio non riguarda soltanto il modo in cui agisco, ma anche il modo in cui percepisco, interpreto e vivo ciò che mi circonda." },
    ],
  },
];

export const quotes = principles.flatMap((principle) =>
  principle.excerpts.map((excerpt) => ({
    id: `${principle.id}/${excerpt.id}`,
    text: excerpt.text,
    principle,
  })),
);
