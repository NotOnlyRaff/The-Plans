import { describe, expect, it } from "vitest";
import { changedRelations, changedResourceIds, needsCurrentOption, type RelationValues } from "../../src/missions/taskRelations";

const parent = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const project = "33333333-3333-4333-8333-333333333333";
const saved: RelationValues = { parentId: parent, projectId: project, goalId: null, topicId: null };

describe("Relazioni del Mission Architect", () => {
  it("mostra il genitore attuale quando non è fra le opzioni dell'area", () => {
    expect(needsCurrentOption(parent, [other])).toBe(true);
    expect(needsCurrentOption(parent, [parent, other])).toBe(false);
    expect(needsCurrentOption(null, [other])).toBe(false);
    expect(needsCurrentOption(parent, undefined)).toBe(false);
  });

  it("non invia relazioni invariate, così il salvataggio non stacca il sottotask", () => {
    expect(changedRelations(saved, { parentId: parent, projectId: project, goalId: null, topicId: null })).toEqual({});
  });

  it("non invia una relazione le cui opzioni non sono state caricate", () => {
    expect(changedRelations(saved, { parentId: undefined, projectId: undefined })).toEqual({});
  });

  it("invia un cambio esplicito del genitore", () => {
    expect(changedRelations(saved, { parentId: other })).toEqual({ parentId: other });
  });

  it("invia la rimozione esplicita del genitore", () => {
    expect(changedRelations(saved, { parentId: null })).toEqual({ parentId: null });
  });

  it("non tocca le risorse quando l'insieme non cambia", () => {
    expect(changedResourceIds([project], [project, other], [project])).toBeUndefined();
    expect(changedResourceIds([project], undefined, [])).toBeUndefined();
  });

  it("conserva le risorse non visibili nell'area e applica le scelte esplicite", () => {
    expect(changedResourceIds([project], [other], [other])).toEqual([project, other]);
    expect(changedResourceIds([project], [project, other], [])).toEqual([]);
  });
});
