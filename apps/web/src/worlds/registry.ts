import type { ComponentType } from "react";
import type { AreaId, WorldId } from "@the-plan/contracts";

/**
 * Sprint 07 · Personal Worlds registry (contract v1.0.0, docs/worlds/sprint-07-parallel-contract.md).
 * A world is discovered from its own `src/worlds/<id>/manifest.ts`: adding a world never edits App.tsx or this file.
 * The manifest must stay tiny (no heavy imports): the world itself is loaded on demand by `load`.
 */
export interface WorldSection {
  /** Path segment after `#/mondo/<id>/`; "" is the portal. */
  path: string;
  label: string;
  /** Other top-level segments that belong to this section. */
  aliases?: readonly string[];
}

export interface WorldProps {
  /** Sub-path after `#/mondo/<id>/` (without the query). */
  path: string;
  query: URLSearchParams;
  /** Full hash, for keys and return links. */
  route: string;
}

export interface WorldManifest {
  id: WorldId;
  areaId: AreaId;
  title: string;
  codename: string;
  tagline: string;
  /** Accent of the world (the sphere's colour family); used only inside the world shell. */
  accent: string;
  sections: readonly WorldSection[];
  /** A world can resolve a canonical topic to a readable in-world link. */
  missionTopic?: (id: string) => { endpoint: string; href: string };
  load: () => Promise<{ default: ComponentType<WorldProps> }>;
}

const modules = import.meta.glob<{ manifest: WorldManifest }>("./*/manifest.ts", { eager: true });

export const worlds: readonly WorldManifest[] = Object.values(modules).map((module) => module.manifest).sort((a, b) => a.id.localeCompare(b.id));

export const worldPrefix = "#/mondo/";

export function worldHref(id: string, path = "", query?: Record<string, string | undefined>) {
  const search = new URLSearchParams(Object.entries(query ?? {}).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  return `${worldPrefix}${id}${path ? `/${path}` : ""}${search ? `?${search}` : ""}`;
}

export function worldForArea(areaId: string) {
  return worlds.find((world) => world.areaId === areaId);
}

export function parseWorldRoute(route: string) {
  if (!route.startsWith(worldPrefix)) return null;
  const [pathPart, queryPart = ""] = route.slice(worldPrefix.length).split("?");
  const [id = "", ...rest] = pathPart!.split("/");
  const world = worlds.find((entry) => entry.id === id);
  if (!world) return { world: null, id, path: "", query: new URLSearchParams(queryPart) };
  return { world, id, path: rest.filter(Boolean).join("/"), query: new URLSearchParams(queryPart) };
}
