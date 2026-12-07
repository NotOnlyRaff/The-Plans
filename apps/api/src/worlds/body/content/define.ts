/**
 * Sprint 07 · THE BODY public catalog: authoring helpers for the anatomical taxonomy.
 * Texts are original summaries written for THE PLAN from the references listed in `sources.ts`
 * (OpenStax Anatomy and Physiology 2e, CC BY 4.0; Terminologia Anatomica). Geometry ids come from BodyParts3D (CC BY-SA 2.1 JP).
 */
export type StructureKind = "region" | "group" | "muscle" | "head" | "portion" | "joint" | "ligament" | "tendon" | "meniscus" | "cartilage" | "bone" | "fascia";

export interface StructureContent {
  /** Origin (proximal attachment), insertion (distal attachment). */
  origin?: string;
  insertion?: string;
  actions?: string[];
  innervation?: string;
  /** Ids of structures. */
  synergists?: string[];
  antagonists?: string[];
  stability?: string;
  sport?: string;
  /** Deeper educational text (second level of consultation). */
  deep?: string;
  /** Plain, explicit warnings about what the catalog does NOT claim (e.g. no isolation). */
  caution?: string;
}

export interface StructureEntry extends StructureContent {
  id: string;
  kind: StructureKind;
  parentId: string | null;
  nameIt: string;
  nameEn: string;
  latin?: string;
  synonyms?: string[];
  summary: string;
  /** BodyParts3D mesh ids (right side or midline; the left side is mirrored). Empty = not in the 3D model. */
  meshes?: string[];
  joints?: string[];
  movements?: string[];
  sources?: string[];
}

type Extra = Omit<StructureEntry, "id" | "kind" | "parentId" | "nameIt" | "nameEn" | "summary">;

export const entry = (kind: StructureKind) => (id: string, parentId: string | null, nameIt: string, nameEn: string, summary: string, extra: Extra = {}): StructureEntry =>
  ({ id, kind, parentId, nameIt, nameEn, summary, sources: ["openstax-ap2e", "ta2"], ...extra });

export const region = entry("region");
export const group = entry("group");
export const muscle = entry("muscle");
export const head = entry("head");
export const portion = entry("portion");
export const joint = entry("joint");
export const ligament = entry("ligament");
export const tendon = entry("tendon");
export const bone = entry("bone");
