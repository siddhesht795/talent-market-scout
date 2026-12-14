# Box 3 — Job retrieval

Generated from the compiled retrieval LangGraph.

```mermaid
---
config:
  flowchart:
    curve: linear
---
graph TD;
	__start__([<p>__start__</p>]):::first
	prepare(prepare)
	fetch_postings(fetch_postings)
	broaden_search(broaden_search)
	finish_search(finish_search)
	__end__([<p>__end__</p>]):::last
	__start__ --> prepare;
	broaden_search --> fetch_postings;
	fetch_postings -. &nbsp;broaden&nbsp; .-> broaden_search;
	fetch_postings -. &nbsp;finish&nbsp; .-> finish_search;
	prepare --> fetch_postings;
	finish_search --> __end__;
	fetch_postings -. &nbsp;fetch&nbsp; .-> fetch_postings;
	classDef default fill:#f2f0ff,line-height:1.2
	classDef first fill-opacity:0
	classDef last fill:#bfb6fc

```
