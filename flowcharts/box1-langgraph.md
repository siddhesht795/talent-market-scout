# Box 1 — Hiring intake

Generated from the compiled LangGraph.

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
	__end__([<p>__end__</p>]):::last
	__start__ --> update_profile;
	ask --> update_profile;
	update_profile -. &nbsp;finish&nbsp; .-> __end__;
	update_profile -. &nbsp;clarify&nbsp; .-> ask;
	classDef default fill:#f2f0ff,line-height:1.2
	classDef first fill-opacity:0
	classDef last fill:#bfb6fc

```
