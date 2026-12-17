/** Sprint 07 · bibliographic sources cited by the public catalog. Checked on 2026-12-07; see docs/worlds/body/sprint-07-body-content-sources.md. */
export interface SourceEntry { id: string; title: string; publisher: string; year: number; url: string; license: string; use: string }

export const sources: SourceEntry[] = [
  { id: "openstax-ap2e", title: "Anatomy and Physiology 2e", publisher: "OpenStax, Rice University", year: 2022, url: "https://openstax.org/details/books/anatomy-and-physiology-2e", license: "CC BY 4.0", use: "Riferimento per origini, inserzioni, azioni e innervazioni; testi riscritti in italiano, nessuna copia testuale." },
  { id: "ta2", title: "Terminologia Anatomica, 2nd ed.", publisher: "FIPAT / IFAA", year: 2019, url: "https://ta2viewer.openanatomy.org/", license: "Terminologia di riferimento (nomi)", use: "Nomenclatura latina e inglese delle strutture." },
  { id: "bp3d", title: "BodyParts3D 3.0", publisher: "Database Center for Life Science (DBCLS), Japan", year: 2011, url: "https://lifesciencedb.jp/bp3d/", license: "CC BY-SA 2.1 JP", use: "Geometria del modello 3D e dell’atlante 2D derivato (file in apps/web/public/anatomy, stessa licenza)." },
  { id: "aspetar-acl-2023", title: "Aspetar clinical practice guideline on rehabilitation after anterior cruciate ligament reconstruction", publisher: "Br J Sports Med 2023;57(9):500-514", year: 2023, url: "https://doi.org/10.1136/bjsports-2022-106158", license: "Citazione bibliografica", use: "Contesto educativo sulla riabilitazione dopo ricostruzione del LCA: nessun protocollo o criterio viene applicato automaticamente." },
  { id: "eu-us-meniscus-2024", title: "EU-US Meniscus Rehabilitation 2024 Consensus, Part I", publisher: "Knee Surg Sports Traumatol Arthrosc 2025;33(8):3002-3013", year: 2025, url: "https://doi.org/10.1002/ksa.12674", license: "Citazione bibliografica", use: "Contesto educativo su meniscectomia e sutura meniscale; le restrizioni reali dipendono dal chirurgo." },
];
