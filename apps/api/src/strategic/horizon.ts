
import type { Pool, PoolClient } from "pg";
import type { HorizonData, HorizonEntity } from "../../../../packages/contracts/strategy/strategic.js";

export async function readHorizon(pool: Pool | PoolClient, relationLimit: number | null = null, includeArchived = false): Promise<HorizonData> {
  const { rows } = await pool.query<HorizonEntity>(`
    with memberships as (
      select goal_id as id, array_agg(area_id order by area_id) as areas from the_plan.goal_areas group by goal_id
    ), project_memberships as (
      select project_id as id, array_agg(area_id order by area_id) as areas from the_plan.project_areas group by project_id
    ), nodes as (
      select g.id, 'goal' as kind, g.title, g.target_date, g.horizon::text as horizon, m.areas,
        case when g.archived_at is null then g.status::text else 'ARCHIVED' end as status, '{}'::uuid[] as parents, g.updated_at
      from the_plan.goals g left join memberships m on g.id=m.id where g.archived_at is null or $1
      union all
      select p.id, 'project', p.title, p.target_date, null, m.areas, p.status::text,
        array(select goal_id from the_plan.project_goals where project_id=p.id order by goal_id), p.updated_at
      from the_plan.projects p left join project_memberships m on p.id=m.id where p.archived_at is null
      union all
      select t.id, 'milestone', t.title, t.target_date, null, coalesce(g.areas,p.areas),
        case when t.completed then 'COMPLETED' else 'PLANNED' end,
        array_remove(array[t.goal_id,t.project_id],null), t.updated_at
      from the_plan.milestones t left join memberships g on t.goal_id=g.id
      left join project_memberships p on t.project_id=p.id where t.archived_at is null
    ) select id,kind,title,target_date::text as "targetDate",horizon,coalesce(areas,'{}') as "areaIds",
      status,parents as "parentIds",updated_at::text as revision
    from nodes order by target_date nulls last,title,id limit 1001`, [includeArchived]);
  const entities = rows.slice(0, 1000);
  const goalIds = entities.filter((entry) => entry.kind === "goal").map((entry) => entry.id);
  const [areas, relations] = await Promise.all([
    pool.query<HorizonData["areas"][number]>("select id,title,accent from the_plan.areas order by title"),
    pool.query<HorizonData["relations"][number]>(`select from_goal as "from",to_goal as "to",kind,note
      from the_plan.strategic_goal_relations where from_goal=any($1::uuid[]) and to_goal=any($1::uuid[])
      order by from_goal,to_goal,kind limit $2`, [goalIds, relationLimit === null ? null : relationLimit + 1]),
  ]);
  return { entities, areas: areas.rows, relations: relationLimit === null ? relations.rows : relations.rows.slice(0, relationLimit),
    hasMore: rows.length > entities.length || relationLimit !== null && relations.rows.length > relationLimit };
}
