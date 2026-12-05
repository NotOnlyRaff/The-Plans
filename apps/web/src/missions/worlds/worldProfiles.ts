interface WorldProfile {
  codename: string;
  heading: string;
  description: string;
  rhythm: "practice" | "plan" | "reflect";
  library: string;
}

const profiles: Record<string, WorldProfile> = {
  universita: {
    codename: "KNOWLEDGE NEXUS",
    heading: "Studio, università e lingue",
    description: "Raccogli il materiale di un corso, organizza gli esami e tieni traccia delle sessioni di studio.",
    rhythm: "plan",
    library: "Biblioteca di studio",
  },
  lavoro: {
    codename: "OPERATIONS CENTER",
    heading: "Lavoro e progetti",
    description: "Tieni insieme progetti, attività e competenze. Usa gli obiettivi per tracciare la roadmap professionale.",
    rhythm: "plan",
    library: "Risorse professionali",
  },
  musica: {
    codename: "SOUND LAB",
    heading: "Studio musicale e produzione",
    description: "Passa dalla teoria alla tastiera e alla produzione, con sessioni, riferimenti e progetti collegati.",
    rhythm: "practice",
    library: "Biblioteca musicale",
  },
  rap: {
    codename: "LYRICAL CHAMBER",
    heading: "Scrittura, rime e freestyle",
    description: "Conserva i testi, sviluppa le raccolte di rime e annota le sessioni di pratica.",
    rhythm: "practice",
    library: "Biblioteca hip-hop",
  },
  "allenamento-fisico": {
    codename: "HUMAN PERFORMANCE LAB",
    heading: "Allenamento e recupero",
    description: "Organizza sedute, esercizi e appunti. Registra le indicazioni ricevute dai professionisti che ti seguono.",
    rhythm: "practice",
    library: "Materiali per l’allenamento",
  },
  "lavoro-mentale": {
    codename: "INNER SPACE",
    heading: "Equilibrio e comunicazione",
    description: "Uno spazio per il diario, le riflessioni e i principi a cui tornare nel tempo.",
    rhythm: "reflect",
    library: "Materiali e letture",
  },
};

export function worldProfile(id: string): WorldProfile {
  return profiles[id] ?? {
    codename: "PERSONAL WORLD",
    heading: "Area personale",
    description: "Organizza le attività e i materiali dell’area.",
    rhythm: "plan",
    library: "Biblioteca",
  };
}
