// zeqqat_loop's action "guide": how to write a loop. Served when asked for,
// so the tool list stays small. The example is checked by a unit test, so it
// can't drift from the parser.

export const GUIDE_EXAMPLE = {
  name: "Weekly page check",
  kind: "growth",
  description: "Every week, takes the pages people visit most and checks that Google has indexed them.",
  definition: {
    trigger: { type: "interval", every: "Every Monday 9:00" },
    runsNote: "Search numbers take days to settle.",
    vars: {
      website_id: { value: "", about: "Your website's id in Umami" },
      site_url: { value: "", about: "Your site's address, like https://example.com" },
      project_id: { value: "", about: "Your project in OpenSEO" },
    },
    steps: [
      {
        id: "top_pages",
        title: "Check top pages",
        type: "workflow",
        about: "Takes last week's most visited pages from Umami and has OpenSEO check them in Google.",
        steps: [
          {
            id: "pages",
            calls: "umami.getWebsiteMetrics",
            inputs: { websiteId: "{{vars.website_id}}", startAt: "{{daysAgoMs 7}}", endAt: "{{nowMs}}", type: "path", limit: 10 },
            outputs: { rows: "$" },
          },
          {
            id: "indexed",
            calls: "openseo.inspect_urls",
            if: "steps.top_pages.pages.rows.length > 0",
            inputs: { projectId: "{{vars.project_id}}", urls: { $each: "{{steps.top_pages.pages.rows}}", $as: "{{vars.site_url}}{{item.x}}", $max: 10 } },
            outputs: { results: "results" },
          },
        ],
      },
      {
        id: "fix",
        title: "Pick what to fix",
        type: "ai",
        instructions: "Look at the pages Google hasn't indexed. Pick the one worth most, say why it isn't indexed, and draft the fix.",
      },
      { id: "ask", title: "Ask before publishing", type: "check", rule: "the fix changes a page's address or removes text" },
    ],
    kpi: {
      name: "Visitors, last 7 days",
      unit: "visitors",
      aim: "up",
      read: { calls: "umami.getWebsiteStats", inputs: { websiteId: "{{vars.website_id}}", startAt: "{{daysAgoMs 7}}", endAt: "{{nowMs}}" }, value: "visitors" },
    },
  },
} as const;

export const LOOP_GUIDE = `How to write a Zeqqat loop (action "save": name, description, kind, definition).

Before you save: agree with the user on the KPI (one number) and the steps. Look up every tool with zeqqat_search and zeqqat_describe, and run the read ones once to see what their answers look like.

kind: growth keeps moving the KPI and never stops. goal stops when it reaches kpi.target. guard holds it between kpi.min and kpi.max and acts when it slips.

definition:
- trigger: { type: "interval", every: "Every Monday 9:00" }, { type: "event", event: "After each deploy" } or { type: "manual" }. Saving it doesn't start laps: the user sets a schedule on the loop's page, and then Zeqqat runs them itself with a model they pick. Such a lap has the connected apps and nothing else (no browser, no files), so keep steps that need those apart from the rest.
- runsNote: why that often.
- steps, up to 12, in order, each with id, title (a few words), type and about (one plain sentence):
  - workflow: steps Zeqqat runs itself, in order, with no AI, passing one app's answer to the next. Put everything that is the same every lap here, reading and writing.
  - ai: instructions for work that needs judgment. You do it.
  - check: rule, when to ask the user. It asks only when the rule is true.
- kpi: { name, unit, aim: "up" | "down" | "hold", target, min, max, read }. read is a read tool Zeqqat calls after each lap: { calls, inputs, value, orElse }. value is the path to the number (rows.*.clicks adds every row up); orElse is the number when nothing is there. Leave read out only when no app has the number.
- vars: { site: { value: "...", about: "Your site in Search Console" } }. Anything that differs per account goes here, never in the steps, so the loop can be shared.
- apps: slugs of apps only the ai steps use.
- pauseAfterBadLaps: default 2.

A workflow's steps, up to 20: { id, calls, inputs, outputs, ... }
- calls: "<app>.<operationId>", like umami.getWebsiteStats.
- outputs: { name: "path.in.the.answer" }, "$" for the whole answer. Later steps read only what is named here.
- if: runs only when true: steps.top_pages.pages.rows.length > 0 && vars.mode == "full"
- retries: tries in all, 1 to 5 (default 3). A call that may have changed something is never sent twice.
- poll: { until: "result.status == \\"done\\"", every_s: 10, for_s: 600 }, read tools only: asks again until true.
- compensate: { calls, inputs }: how to undo this step if a later one fails. on_failure: "silent" next to steps leaves things as they are.
- continue_on_error: true goes on when it fails. requires_approval: true asks the user every lap.
- Saving something every lap: list what is there first, then save new with one step and replace by id with another, each with an if, so a lap never leaves a second copy. An id out of a list: { "$each": "{{steps.a.find.reports}}", "$as": "{{item.id}}", "$where": "item.title == \\"Weekly pages\\"", "$max": 1, "$join": "" }.
- instance: a short name when the workflow uses one app twice (staging, prod).

Templates in inputs:
- {{today}} {{daysAgo 28}} are dates, {{now}} {{nowMs}} {{daysAgoMs 28}} times, {{lap}}, {{vars.site}}
- {{steps.<step>.<workflow step>.<output>}}, or {{steps.<ai step>.<field>}}. With a fallback: {{steps.a.b.total ?? 0}}
- A list, one entry per item: { "$each": "{{steps.a.b.rows}}", "$as": "https://{{vars.domain}}{{item.x}}", "$where": "item.y > 10", "$max": 10 }. Add "$join": "\\n" for text. { "$text": ["Top pages:\\n", { "$each": ... }] } glues text together.

Example (action "save"):
${JSON.stringify(GUIDE_EXAMPLE)}`;
