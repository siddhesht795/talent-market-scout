# Boxes 1 and 2 — Intake and search planning

Generated from the compiled LangGraph with plan approval enabled.

```mermaid
---
config:
  flowchart:
    curve: linear
---
graph TD;
	__start__([<p>__start__</p>]):::first
	update_profile(update_profile)
	ask(ask)
	draft_search_plan(draft_search_plan)
	review_plan(review_plan)
	__end__([<p>__end__</p>]):::last
	__start__ --> update_profile;
	ask --> update_profile;
	draft_search_plan -. &nbsp;finish&nbsp; .-> __end__;
	draft_search_plan -. &nbsp;drafted&nbsp; .-> review_plan;
	review_plan -. &nbsp;finish&nbsp; .-> __end__;
	update_profile -. &nbsp;finish&nbsp; .-> __end__;
	update_profile -. &nbsp;clarify&nbsp; .-> ask;
	update_profile -. &nbsp;plan&nbsp; .-> draft_search_plan;
	draft_search_plan -. &nbsp;revise&nbsp; .-> draft_search_plan;
	review_plan -. &nbsp;retry&nbsp; .-> review_plan;
	classDef default fill:#f2f0ff,line-height:1.2
	classDef first fill-opacity:0
	classDef last fill:#bfb6fc

```
