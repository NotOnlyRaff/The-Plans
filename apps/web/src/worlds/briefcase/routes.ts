/**
 * Sprint 07.14 · THE BRIEFCASE keeps four destinations. Addresses of the retired sections (bookmarks, history, old links)
 * lead to the place where that work lives now. Returns the new sub-path, or null when the address is current.
 */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export const careerViews = ["", "finance", "projects", "savings"] as const;
export const projectTabs = ["", "missions", "finance"] as const;
export type CareerView = typeof careerViews[number];
export type ProjectTab = typeof projectTabs[number];

export function retiredRoute(path: string): string | null {
  const [section = "", item = "", tab = "", ...rest] = path.split("/");
  if (section === "") return null;
  if (section === "career") return careerViews.includes(item as CareerView) && !tab ? null : "career";
  if (section === "projects") {
    if (item === "finance") return "career/projects";
    if (!item) return null;
    if (!uuid.test(item)) return "projects";
    return projectTabs.includes(tab as ProjectTab) && !rest.length ? null : `projects/${item}`;
  }
  return "";
}
