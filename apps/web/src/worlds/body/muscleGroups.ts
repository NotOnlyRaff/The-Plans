/**
 * Sprint 07.15 · single frontend source of truth for the functional taxonomy of THE BODY.
 * The medical atlas (170+ muscle meshes, 130+ structures) is read through 24 training groups in 6 regions:
 * every muscle mesh of `body.glb` and every structure an exercise can name resolves to exactly one group.
 */
export type RegionId = "petto" | "dorso" | "spalle" | "braccia" | "core" | "gambe";
export type MuscleGroupId =
  | "chest-upper" | "chest-mid-low"
  | "back-lats" | "back-traps" | "back-mid" | "back-lower"
  | "delt-front" | "delt-side" | "delt-rear" | "rotator-cuff" | "neck"
  | "biceps" | "triceps" | "forearms"
  | "abs" | "obliques" | "serratus"
  | "glutes" | "quads" | "hamstrings" | "adductors" | "hip-flexors" | "calves" | "tibialis";

export interface MuscleGroup {
  id: MuscleGroupId;
  region: RegionId;
  name: string;
  /** Label for pills, badges and cards. */
  short: string;
  /** What the group does, in training language. */
  role: string;
  movement: string;
  synergists: MuscleGroupId[];
  antagonists: MuscleGroupId[];
  /** Side of the body the camera shows when the group is chosen from a list. */
  view: "front" | "back" | "left";
  /** Structure written when the owner picks this group (personal exercises) and opened first in the anatomical detail. */
  structure: string;
  /** Mesh names of `body.glb`; `*` stands for any text. */
  meshes: string[];
  /** Structures of the catalog that are not themselves a mesh name of this group. */
  structures: string[];
}

export const regions: readonly { id: RegionId; name: string; short: string }[] = [
  { id: "petto", name: "Petto", short: "Petto" },
  { id: "dorso", name: "Dorso", short: "Dorso" },
  { id: "spalle", name: "Spalle & Collo", short: "Spalle" },
  { id: "braccia", name: "Braccia", short: "Braccia" },
  { id: "core", name: "Addome & Core", short: "Addome & Core" },
  { id: "gambe", name: "Gambe & Glutei", short: "Gambe & Glutei" },
];

export const muscleGroups: readonly MuscleGroup[] = [
  // ── Petto
  {
    id: "chest-upper", region: "petto", name: "Pettorale Alto (Clavicolare)", short: "Pettorale Alto", view: "front", structure: "pectoralis-major-clavicular",
    role: "Porta il braccio in avanti e verso l’alto: è la parte che dà pienezza sotto la clavicola.", movement: "Spinte inclinate e croci dal basso verso l’alto",
    synergists: ["delt-front", "triceps"], antagonists: ["back-lats", "back-mid"],
    meshes: ["clavicular-part-of-pectoralis-major"], structures: ["pectoralis-major-clavicular"],
  },
  {
    id: "chest-mid-low", region: "petto", name: "Pettorale Medio e Basso", short: "Pettorale Medio e Basso", view: "front", structure: "pectoralis-major-sternocostal",
    role: "Avvicina il braccio alla linea centrale del corpo: è il motore di ogni spinta orizzontale.", movement: "Panca piana, piegamenti, croci e dip",
    synergists: ["triceps", "delt-front", "serratus"], antagonists: ["back-mid", "delt-rear"],
    meshes: ["sternocostal-part-of-pectoralis-major", "abdominal-part-of-pectoralis-major", "pectoralis-minor", "subclavius"],
    structures: ["chest", "pectoralis-major", "pectoralis-major-sternocostal", "pectoralis-major-abdominal"],
  },
  // ── Dorso
  {
    id: "back-lats", region: "dorso", name: "Gran Dorsale & Grande Rotondo", short: "Gran Dorsale", view: "back", structure: "latissimus-dorsi",
    role: "Tira il braccio verso il basso e dietro il corpo: costruisce la larghezza della schiena.", movement: "Trazioni, lat machine e rematori",
    synergists: ["biceps", "back-mid", "delt-rear"], antagonists: ["delt-side", "chest-upper"],
    meshes: ["latissimus-dorsi", "teres-major"], structures: ["upper-back"],
  },
  {
    id: "back-traps", region: "dorso", name: "Trapezio", short: "Trapezio", view: "back", structure: "trapezius",
    role: "Solleva, arretra e ruota la scapola: sostiene collo e spalle in ogni carico sopra la testa.", movement: "Scrollate, face pull e trasporti",
    synergists: ["back-mid", "delt-rear"], antagonists: ["serratus", "chest-mid-low"],
    meshes: ["*-part-of-trapezius", "levator-scapulae"], structures: ["scapular-muscles", "trapezius", "trapezius-upper", "trapezius-middle", "trapezius-lower"],
  },
  {
    id: "back-mid", region: "dorso", name: "Centro Schiena (Romboidi)", short: "Centro Schiena", view: "back", structure: "rhomboids",
    role: "Avvicina le scapole alla colonna: dà spessore alla schiena e stabilità alle spalle.", movement: "Rematori e tirate orizzontali",
    synergists: ["back-traps", "back-lats", "delt-rear"], antagonists: ["chest-mid-low", "serratus"],
    meshes: ["rhomboid-*", "serratus-posterior-*"], structures: ["rhomboids"],
  },
  {
    id: "back-lower", region: "dorso", name: "Lombari (Erettori Spinali)", short: "Lombari", view: "back", structure: "erector-spinae",
    role: "Estende la colonna e la tiene ferma sotto carico: protegge la schiena negli stacchi e negli squat.", movement: "Stacchi, good morning e iperestensioni",
    synergists: ["glutes", "hamstrings"], antagonists: ["abs"],
    meshes: ["iliocostalis-*", "longissimus-*", "spinalis-*", "multifidus", "quadratus-lumborum", "*-rotator"],
    structures: ["erector-spinae", "iliocostalis", "longissimus", "spinalis", "transversospinales"],
  },
  // ── Spalle & Collo
  {
    id: "delt-front", region: "spalle", name: "Deltoide Anteriore", short: "Deltoide Anteriore", view: "front", structure: "deltoid-anterior",
    role: "Solleva il braccio davanti al corpo e accompagna ogni spinta.", movement: "Lento avanti e spinte inclinate",
    synergists: ["chest-upper", "triceps", "delt-side"], antagonists: ["delt-rear", "back-lats"],
    meshes: ["clavicular-part-of-deltoid"], structures: ["deltoid-anterior"],
  },
  {
    id: "delt-side", region: "spalle", name: "Deltoide Laterale", short: "Deltoide Laterale", view: "left", structure: "deltoid-lateral",
    role: "Apre il braccio di lato: è la parte che dà larghezza alle spalle.", movement: "Alzate laterali e spinte sopra la testa",
    synergists: ["delt-front", "rotator-cuff", "back-traps"], antagonists: ["back-lats", "chest-mid-low"],
    meshes: ["acromial-part-of-deltoid"], structures: ["shoulder", "deltoid", "deltoid-lateral"],
  },
  {
    id: "delt-rear", region: "spalle", name: "Deltoide Posteriore", short: "Deltoide Posteriore", view: "back", structure: "deltoid-posterior",
    role: "Porta il braccio indietro e bilancia il lavoro delle spinte.", movement: "Alzate posteriori, face pull e rematori",
    synergists: ["back-mid", "back-traps", "rotator-cuff"], antagonists: ["delt-front", "chest-mid-low"],
    meshes: ["spinal-part-of-deltoid"], structures: ["deltoid-posterior"],
  },
  {
    id: "rotator-cuff", region: "spalle", name: "Cuffia dei Rotatori", short: "Cuffia dei Rotatori", view: "back", structure: "rotator-cuff",
    role: "Quattro muscoli profondi che tengono centrata la testa dell’omero mentre i grandi muscoli lavorano.", movement: "Rotazioni esterne e interne della spalla",
    synergists: ["delt-rear", "delt-side"], antagonists: ["chest-mid-low", "back-lats"],
    meshes: ["supraspinatus", "infraspinatus-muscle", "teres-minor", "subscapularis"], structures: ["rotator-cuff", "infraspinatus"],
  },
  {
    id: "neck", region: "spalle", name: "Collo", short: "Collo", view: "front", structure: "neck",
    role: "Muove e stabilizza la testa; lavora in silenzio in quasi ogni esercizio.", movement: "Retrazione del mento, flessione ed estensione del collo",
    synergists: ["back-traps"], antagonists: [],
    meshes: ["sternocleidomastoid", "scalenus-*", "splenius-*", "semispinalis-*", "*-part-of-longus-colli", "longus-capitis", "rectus-capitis-*", "obliquus-capitis-*", "sternohyoid", "omohyoid", "sternothyroid", "thyrohyoid"],
    structures: ["neck", "scalenes", "deep-neck-flexors", "longus-colli", "suboccipitals", "neck-extensors", "splenius", "semispinalis", "infrahyoids"],
  },
  // ── Braccia
  {
    id: "biceps", region: "braccia", name: "Bicipiti & Brachiale", short: "Bicipiti", view: "front", structure: "biceps-brachii",
    role: "Flette il gomito e ruota il palmo verso l’alto.", movement: "Curl e tutte le trazioni",
    synergists: ["forearms", "back-lats"], antagonists: ["triceps"],
    meshes: ["*-head-of-biceps-brachii", "brachialis", "coracobrachialis"], structures: ["arm", "biceps-brachii", "biceps-long-head", "biceps-short-head"],
  },
  {
    id: "triceps", region: "braccia", name: "Tricipiti", short: "Tricipiti", view: "back", structure: "triceps-brachii",
    role: "Distende il gomito: chiude ogni spinta e occupa due terzi del braccio.", movement: "Push down, estensioni, panca e dip",
    synergists: ["chest-mid-low", "delt-front"], antagonists: ["biceps"],
    meshes: ["*-head-of-triceps-brachii", "anconeus"], structures: ["triceps-brachii", "triceps-long-head", "triceps-lateral-head", "triceps-medial-head"],
  },
  {
    id: "forearms", region: "braccia", name: "Avambracci & Presa", short: "Avambracci", view: "front", structure: "forearm",
    role: "Muove polso e dita: la presa decide quanto puoi tirare e trasportare.", movement: "Curl per i polsi, sospensioni e farmer walk",
    synergists: ["biceps"], antagonists: [],
    meshes: [
      "brachioradialis", "flexor-carpi-radialis", "palmaris-longus", "*-head-of-flexor-carpi-ulnaris", "*-head-of-flexor-digitorum-superficialis", "flexor-digitorum-profundus",
      "flexor-pollicis-longus", "*-head-of-pronator-teres", "pronator-quadratus", "supinator", "extensor-carpi-radialis-*", "*-head-of-extensor-carpi-ulnaris", "extensor-digitorum",
      "extensor-digiti-minimi", "extensor-indicis", "abductor-pollicis-*", "extensor-pollicis-*", "opponens-pollicis", "*-head-of-flexor-pollicis-brevis", "*-head-of-adductor-pollicis",
      "*-digiti-minimi-of-hand", "*-digiti-minimi-brevis-of-hand", "set-of-*-of-hand",
    ],
    structures: ["forearm", "forearm-flexors", "flexor-carpi-ulnaris", "flexor-digitorum-superficialis", "pronators", "pronator-teres", "forearm-extensors", "extensor-carpi-radialis", "extensor-carpi-ulnaris", "thumb-extrinsic", "hand", "thenar", "adductor-pollicis", "hypothenar", "hand-intrinsics"],
  },
  // ── Addome & Core
  {
    id: "abs", region: "core", name: "Addominali (Retto dell’Addome)", short: "Addominali", view: "front", structure: "rectus-abdominis",
    role: "Avvicina le costole al bacino e impedisce alla schiena di inarcarsi sotto carico.", movement: "Crunch, plank e sollevamenti delle gambe",
    synergists: ["obliques", "hip-flexors"], antagonists: ["back-lower"],
    meshes: ["rectus-abdominis", "pyramidalis"], structures: ["core", "abdominals"],
  },
  {
    id: "obliques", region: "core", name: "Obliqui & Trasverso", short: "Obliqui", view: "front", structure: "external-oblique",
    role: "Ruota e inclina il busto, e lo blocca quando un carico prova a torcerlo.", movement: "Rotazioni, plank laterale e pallof press",
    synergists: ["abs", "serratus"], antagonists: ["back-lower"],
    meshes: ["external-oblique", "internal-oblique", "transversus-abdominis"], structures: ["pelvic-floor"],
  },
  {
    id: "serratus", region: "core", name: "Dentato Anteriore & Core Respiratorio", short: "Dentato & Respiro", view: "left", structure: "serratus-anterior",
    role: "Tiene la scapola aderente alle costole e, con diaframma e intercostali, governa il respiro.", movement: "Scivolamenti al muro, piegamenti e respirazione",
    synergists: ["chest-mid-low", "obliques"], antagonists: ["back-mid", "back-traps"],
    meshes: ["serratus-anterior", "diaphragm", "*-intercostal-muscle", "transversus-thoracis"], structures: ["respiratory"],
  },
  // ── Gambe & Glutei
  {
    id: "glutes", region: "gambe", name: "Glutei", short: "Glutei", view: "back", structure: "gluteus-maximus",
    role: "Estende e apre l’anca: è la maggiore riserva di forza del corpo e stabilizza il bacino.", movement: "Hip thrust, squat, stacchi e affondi",
    synergists: ["hamstrings", "adductors", "back-lower"], antagonists: ["hip-flexors"],
    meshes: ["gluteus-*", "piriformis", "gemellus-*", "obturator-*", "quadratus-femoris"], structures: ["hip-glutes", "deep-hip-rotators"],
  },
  {
    id: "quads", region: "gambe", name: "Quadricipiti", short: "Quadricipiti", view: "front", structure: "quadriceps",
    role: "Distende il ginocchio e frena ogni discesa: è il motore di squat e affondi.", movement: "Squat, leg press, affondi e leg extension",
    synergists: ["glutes", "adductors"], antagonists: ["hamstrings"],
    meshes: ["rectus-femoris", "vastus-*"], structures: ["thigh", "quadriceps"],
  },
  {
    id: "hamstrings", region: "gambe", name: "Femorali (Ischiocrurali)", short: "Femorali", view: "back", structure: "hamstrings",
    role: "Flette il ginocchio ed estende l’anca: frena la gamba nella corsa.", movement: "Stacco rumeno, leg curl e nordic curl",
    synergists: ["glutes", "calves"], antagonists: ["quads"],
    meshes: ["*-head-of-biceps-femoris", "semitendinosus", "semimembranosus", "popliteus"], structures: ["hamstrings", "biceps-femoris-long-head", "biceps-femoris-short-head"],
  },
  {
    id: "adductors", region: "gambe", name: "Adduttori (Interno Coscia)", short: "Adduttori", view: "front", structure: "adductors",
    role: "Riporta la coscia verso l’interno e stabilizza il bacino nelle accosciate larghe.", movement: "Adductor machine, copenhagen plank e squat larghi",
    synergists: ["glutes", "quads"], antagonists: ["glutes"],
    meshes: ["adductor-magnus", "adductor-minimus", "adductor-longus", "adductor-brevis", "gracilis", "pectineus"], structures: ["adductors"],
  },
  {
    id: "hip-flexors", region: "gambe", name: "Flessori dell’Anca", short: "Flessori Anca", view: "front", structure: "iliopsoas",
    role: "Porta il ginocchio verso il petto e guida il passo.", movement: "Sollevamenti delle gambe, corsa e allungamenti in affondo",
    synergists: ["quads", "abs"], antagonists: ["glutes"],
    meshes: ["iliacus", "psoas-major", "tensor-fasciae-latae", "sartorius"], structures: ["iliopsoas"],
  },
  {
    id: "calves", region: "gambe", name: "Polpacci", short: "Polpacci", view: "back", structure: "leg-posterior-superficial",
    role: "Spinge il piede contro il suolo in ogni passo, corsa e salto.", movement: "Calf raise in piedi e seduto",
    synergists: ["hamstrings"], antagonists: ["tibialis"],
    meshes: ["*-head-of-gastrocnemius", "soleus", "plantaris", "tibialis-posterior", "flexor-digitorum-longus", "flexor-hallucis-longus"],
    structures: ["lower-leg", "leg-posterior-superficial", "gastrocnemius", "gastrocnemius-medial-head", "gastrocnemius-lateral-head", "leg-posterior-deep"],
  },
  {
    id: "tibialis", region: "gambe", name: "Tibiale & Stinco", short: "Tibiale & Stinco", view: "front", structure: "tibialis-anterior",
    role: "Solleva la punta del piede e, con peronieri e muscoli del piede, controlla l’appoggio.", movement: "Sollevamento delle punte ed equilibrio su una gamba",
    synergists: [], antagonists: ["calves"],
    meshes: [
      "tibialis-anterior", "fibularis-*", "extensor-hallucis-*", "extensor-digitorum-longus", "extensor-digitorum-brevis", "abductor-hallucis", "flexor-digitorum-brevis", "flexor-accessorius",
      "*-head-of-flexor-hallucis-brevis", "*-head-of-adductor-hallucis", "*-digiti-minimi-of-foot", "*-digiti-minimi-brevis-of-foot", "*-lumbrical-of-foot", "*-interosseous-of-foot", "set-of-*-of-foot",
    ],
    structures: ["leg-anterior", "leg-lateral", "foot-dorsal", "foot-plantar", "abductor-digiti-minimi-foot", "quadratus-plantae", "lumbricals-foot", "flexor-hallucis-brevis", "adductor-hallucis", "flexor-digiti-minimi-brevis-foot", "interossei-foot"],
  },
];

/**
 * Joints, ligaments, tendons and bones are not muscles: they keep their own anatomical card.
 * When a personal exercise names only one of them, it is filed under the muscle group that acts on it.
 */
const nearby: Record<string, MuscleGroupId> = {
  "cervical-spine": "neck",
  "glenohumeral-joint": "rotator-cuff", scapulothoracic: "back-traps", "acromioclavicular-joint": "delt-side",
  "elbow-joint": "triceps", "elbow-tendons": "forearms", "elbow-collateral-ligaments": "forearms", "wrist-joint": "forearms",
  "thoracic-spine": "back-lower", "lumbar-spine": "back-lower",
  "hip-joint": "glutes", "iliotibial-tract": "quads",
  knee: "quads", "knee-joint": "quads", "patellofemoral-joint": "quads", patella: "quads", acl: "quads", pcl: "quads", mcl: "quads", lcl: "quads",
  "medial-meniscus": "quads", "lateral-meniscus": "quads", "patellar-tendon": "quads", "quadriceps-tendon": "quads", "knee-articular-cartilage": "quads",
  "calcaneal-tendon": "calves",
  "ankle-foot": "tibialis", "ankle-joint": "tibialis", "subtalar-joint": "tibialis", "ankle-lateral-ligaments": "tibialis", "deltoid-ligament": "tibialis", "long-plantar-ligament": "tibialis",
};

const byId = new Map(muscleGroups.map((group) => [group.id as string, group]));
const pattern = (value: string) => new RegExp(`^${value.split("*").join(".+")}$`, "u");
const exactMeshes = new Map<string, MuscleGroup>();
const meshRules: { test: RegExp; group: MuscleGroup }[] = [];
const structureOwner = new Map<string, MuscleGroup>();
for (const group of muscleGroups) {
  for (const mesh of group.meshes) if (mesh.includes("*")) meshRules.push({ test: pattern(mesh), group }); else exactMeshes.set(mesh, group);
  for (const structure of group.structures) structureOwner.set(structure, group);
}

export function muscleGroup(id: string | null | undefined): MuscleGroup | null {
  return id ? byId.get(id) ?? null : null;
}

export function groupsOf(region: RegionId) {
  return muscleGroups.filter((group) => group.region === region);
}

export function regionOf(id: string | null | undefined) {
  return regions.find((region) => region.id === id) ?? null;
}

/** Every group whose rules accept a mesh: exactly one for each muscle of the model (checked by the test suite). */
export function groupsForMesh(mesh: string): MuscleGroup[] {
  const exact = exactMeshes.get(mesh);
  const found = new Set<MuscleGroup>(exact ? [exact] : []);
  for (const rule of meshRules) if (rule.test.test(mesh)) found.add(rule.group);
  return [...found];
}

const meshCache = new Map<string, MuscleGroup | null>();
export function groupForMesh(mesh: string): MuscleGroup | null {
  let group = meshCache.get(mesh);
  if (group === undefined) { group = groupsForMesh(mesh)[0] ?? null; meshCache.set(mesh, group); }
  return group;
}

/** Group of a muscular structure; null for joints, ligaments, tendons, bones and unknown ids. */
export function groupForStructure(id: string): MuscleGroup | null {
  return structureOwner.get(id) ?? (id in nearby ? null : groupForMesh(id));
}

/** Group an exercise is filed under: its first primary muscle that belongs to one, otherwise the muscle acting on the named joint. */
export function groupForExercise(exercise: { primary: readonly string[] }): MuscleGroup | null {
  for (const id of exercise.primary) { const group = groupForStructure(id); if (group) return group; }
  for (const id of exercise.primary) { const group = muscleGroup(nearby[id]); if (group) return group; }
  return null;
}

/** Distinct groups named by a list of structures, in order. */
export function groupsForStructures(ids: readonly string[]): MuscleGroup[] {
  const out: MuscleGroup[] = [];
  for (const id of ids) { const group = groupForStructure(id); if (group && !out.includes(group)) out.push(group); }
  return out;
}

/**
 * Structures to ask the API about, to learn which exercises train a group as a secondary muscle: the exercise list names only the
 * primary ones. One question per group is enough, plus the few secondary muscles of the catalog that live outside the main
 * structure of their group (body-muscles.test.ts names any that is missing).
 */
export const secondaryLookups: readonly { structure: string; group: MuscleGroupId }[] = [
  ...muscleGroups.map((group) => ({ structure: group.structure, group: group.id })),
  ...["brachialis", "teres-major", "levator-scapulae", "gluteus-minimus", "tensor-fasciae-latae"].map((id) => ({ structure: id, group: groupForStructure(id)!.id })),
];

/** `?s=` of a deep link: a group id, any anatomical structure, or nothing. */
export function resolveFocus(value: string | null): { group: MuscleGroup | null; structure: string | null } {
  if (!value) return { group: null, structure: null };
  const group = muscleGroup(value);
  if (group) return { group, structure: null };
  return { group: groupForStructure(value), structure: value };
}

/**
 * Work sets per group from the API's per-structure counts. One exercise often names two structures of the same group
 * (external + internal oblique), so the group takes the highest count instead of adding the same sets twice.
 */
export function setsByGroup(sets: Record<string, number>): Map<MuscleGroupId, number> {
  const out = new Map<MuscleGroupId, number>();
  for (const [structure, count] of Object.entries(sets)) {
    const group = groupForStructure(structure) ?? muscleGroup(nearby[structure]);
    if (group) out.set(group.id, Math.max(out.get(group.id) ?? 0, count));
  }
  return out;
}
