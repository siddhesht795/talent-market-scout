# Talent Market Scout

**A recruiting research agent that turns a hiring request into a market brief backed by job postings.**

Describe a hire, review the search Scout proposes, and see what comparable employers are advertising. The workspace keeps the conversation, search results, and brief together so you can follow a finding back to its supporting postings.

- **Market evidence:** recent postings, active employers, advertised pay, and frequently requested skills.
- **Recruiter review:** clarify the role, approve the search scope, and inspect why a posting matched.
- **Shareable outputs:** download the analysis as an Excel workbook (`.xlsx`) or the brief as JSON, Markdown, and a single-page PDF.

![Talent Market Scout role picker and workspace](screenshots/feature-tour/01-role-picker.png)

## Contents

- [The problem](#the-problem)
- [How a recruiter uses it](#how-a-recruiter-uses-it)
- [System architecture](#system-architecture)
- [The pipeline, stage by stage](#the-pipeline-stage-by-stage)
- [Repository layout](#repository-layout)
- [Run it locally](#run-it-locally)
- [API](#api)
- [Next steps](#next-steps)

## The problem

A recruiter asked to scope a role in a new market has to answer several questions at once. What titles do comparable employers use? How many relevant jobs are visible? Which skills appear most often, and what pay do employers actually disclose? A title search can surface duplicates, loosely related roles, and ads with no salary. Scout makes the search criteria visible and records how much evidence went into the brief.

## How a recruiter uses it

1. **Describe the hire.** Choose a role and location. Try `Engineer` and `Pune, India`, then answer `Build and maintain ETL data pipelines` when Scout asks what the engineer will do. Add or skip preferences such as work setup, currency, and skills.
2. **Approve the plan.** Review the proposed title, variants, location, dates, posting target, and relevance criteria. Edit anything that would change which ads count as comparable. Save the plan if you want to reuse it.
3. **Inspect the results.** Watch the high, medium, and low confidence counts update after each page is classified. Use **Stop search** to keep the collected postings and end the search after the current page. Afterward, check the search rounds and stop reason, filter postings by confidence, or select examples to start a similar search.
4. **Analyze the market.** Compare recent demand, top employers, disclosed pay, and skill frequency. Export the analysis as an Excel workbook.
5. **Generate the brief.** Review the findings, confidence and support counts, recommended title and salary band, hiring outlook, and run notes. Export the brief as JSON, Markdown, or a single-page PDF.

| What to see | Screenshot |
| --- | --- |
| Scout pauses to ask what kind of engineer the recruiter needs | [Clarification in chat](screenshots/feature-tour/03-clarification.png) |
| The recruiter can edit the search before it runs | [Plan review](screenshots/feature-tour/05-search-plan-review.png) |
| The search ends with 57 unique postings, including 31 clear matches | [Live JSearch run](screenshots/feature-tour/17-live-search-target-reached.png) |
| The result shows why a posting received its match tier | [Posting evidence](screenshots/feature-tour/08-posting-evidence.png) |
| The final brief shows findings, confidence, and support counts | [Market brief](screenshots/feature-tour/12-market-brief.png) |

The [full screenshot walkthrough](screenshots/feature-tour/README.md) includes 18 desktop and mobile captures. It identifies which screens come from the fresh Pune search and which use the saved Mumbai posting sample.

## System architecture

```mermaid
flowchart TD
    Browser["React chat workspace"] <-->|"HTTP and active run ID"| API["FastAPI"]
    API --> Intake["1. Intake: extract and validate hiring profile"]
    Intake --> Clear{"Role and geography clear?"}
    Clear -->|No| Clarify["Pause for a targeted answer"]
    Clarify -->|"Resume same graph thread"| Intake
    Clear -->|Yes| Preferences["Add or skip optional preferences"]
    Preferences --> Plan["2. Draft search plan"]
    Plan --> Review["Pause for approval or edits"]
    Review -->|Approved| Fetch["3. Fetch and evaluate postings"]
    Fetch --> Check{"Enough clear matches or a stop condition?"}
    Check -->|"No: paginate or broaden"| Fetch
    Check -->|"Yes: use collected postings"| Analyze["4. Analyze postings in parallel batches"]
    Analyze --> Brief["5. Draft and validate the brief"]
    Brief --> Output["JSON and Markdown brief"]
    Intake -.-> Checkpoint["In-memory LangGraph checkpointer"]
    Review -.-> Checkpoint
    API -.-> Storage["Local run and preference files"]
```

The browser triggers retrieval, analysis, and brief generation as separate actions. Intake and planning share a checkpointed LangGraph thread. Retrieval, analysis, and brief generation each run their own typed graph and pass structured results between stages.

**Pausing and resuming.** Clarification and plan review use `interrupt()`. FastAPI sends `Command(resume=...)` to the same thread and checks the active turn ID. Approved runs and their results are written to `.runs/`. Preferences use a LangGraph Store with local JSON persistence. In-progress checkpoints are held in memory.

Detailed graphs are available for [intake](flowcharts/box1-langgraph.md), [intake and planning](flowcharts/box2-langgraph.md), and [retrieval](flowcharts/box3-langgraph.md).

## The pipeline, stage by stage

| Stage | What the system does | Code |
| --- | --- | --- |
| **Intake** | Qwen on Groq extracts a typed hiring profile. Python checks extracted values against the recruiter’s message and routes gaps in the role or location to a follow-up. | [intake.py](talent_scout/intake.py) |
| **Planning** | Gemini proposes a primary title, alternatives, and relevance criteria. The plan carries the user’s constraints and search scope into the approval step. | [planning.py](talent_scout/planning.py) |
| **Retrieval** | Gemini selects the first LangChain search action. Internship queries include the requested level and use a required skill as an initial search term. Python handles pagination, date filters, deduplication, and checks the evidence for clear matches. The graph can try a similar title and a wider date window, with at most two broadening rounds. | [retrieval.py](talent_scout/retrieval.py), [jsearch.py](talent_scout/jsearch.py) |
| **Analysis** | LangGraph `Send` distributes extraction in batches of up to 12. Python merges known skill aliases, counts each skill once per posting, and computes demand and compensation from clear matches. Possible matches are reported separately. | [analysis.py](talent_scout/analysis.py) |
| **Brief** | Gemini drafts a Pydantic brief. Python checks evidence references and recommended skills, computes support counts and confidence, and renders JSON, Markdown, and a strictly single-page PDF. The validation loop allows one revision. | [brief.py](talent_scout/brief.py) |

### Phase-by-Phase Flowcharts

#### Phase 1 — Intake & Clarification ([intake.py](talent_scout/intake.py))

```mermaid
flowchart TD
    S(["START"]) --> UP["update_profile: Groq extracts HiringProfile + grounded_updates + direct fallbacks"]
    UP --> R{"route(state)"}
    R -->|"needs_clarification (< 3 asks)"| ASK["ask: LangGraph interrupt(question, field)"]
    ASK -->|"Command(resume=answer)"| UP
    R -->|"ready & optional not asked"| OPT["ask_optional: read InMemoryStore + interrupt(OptionalDetails)"]
    OPT -->|"Command(resume=prefs or skip)"| SAVE["Save currency/work setup to Store + proceed to Phase 2"]
    R -->|"ready & optional done"| SAVE
    R -->|"incomplete (3 asks reached)"| END(["END"])
```

#### Phase 2 — Search Planning & Review ([planning.py](talent_scout/planning.py))

```mermaid
flowchart TD
    IN["Ready HiringProfile"] --> PROBE["discover_location_titles: probe JSearch for real local role titles"]
    PROBE --> DRAFT["draft_search_plan: Gemini drafts PlanDraft with failover across GEMINI_MODELS"]
    DRAFT --> CHK{"Valid PlanDraft & no location in criteria?"}
    CHK -->|"No (attempts < 2)"| DRAFT
    CHK -->|"No (2 failures / unavailable)"| FAIL(["planning_status = failed"])
    CHK -->|"Yes"| REV["review_plan: LangGraph interrupt(search_plan)"]
    REV -->|"approve"| READY(["planning_status = ready (can save plan or reopen review)"])
    REV -->|"edit (PlanEdit)"| VALID{"Valid scope, target & constraints?"}
    VALID -->|Yes| READY
    VALID -->|No| REV
    REV -->|"cancel"| CANCEL(["planning_status = cancelled"])
```

#### Phase 3 — Tool-Calling Retrieval & Verification ([retrieval.py](talent_scout/retrieval.py), [jsearch.py](talent_scout/jsearch.py))

```mermaid
flowchart TD
    S(["START"]) --> PREP["prepare: initial SearchRound, page_budget, exclude_ids/urls"]
    PREP --> FETCH["fetch_postings"]
    subgraph FETCH_STEP["Inside fetch_postings"]
        direction TB
        P1{"First page?"} -->|Yes| TOOL["Gemini binds @tools: search_jobs(country) or clarify_location()"]
        P1 -->|No| CUR["fetch_page with cursor & stored country"]
        TOOL -->|search_jobs| EVAL["Date filter + ID/URL dedup + Gemini evaluate_postings"]
        CUR --> EVAL
        TOOL -->|clarify_location| AMB["stop_reason = ambiguous_location"]
        EVAL --> VER["_verify_match: check quote, country, skills & work setup"]
    end
    FETCH --> AP{"after_page"}
    AP -->|"clear >= target OR budget/error/stop"| FIN["finish_search (target_reached / search_exhausted / stop)"]
    AP -->|"cursor & (round_pages < 3 or no next round)"| FETCH
    AP -->|"round exhausted & broadening left (<=2)"| BR["broaden_search: 1. similar_titles -> 2. date_window x2"]
    BR --> FETCH
    FIN --> END(["END"])
```

#### Phase 4 — Parallel Batch Analysis ([analysis.py](talent_scout/analysis.py))

```mermaid
flowchart TD
    S(["START"]) --> PREP["prepare: filter clear + possible postings (exclude unrelated)"]
    PREP --> RB{"route_batches"}
    RB -->|"0 analyzable postings"| IE["insufficient_evidence"] --> END(["END"])
    RB -->|"LangGraph Send() batches (size = 12)"| B1["extract_batch #1: Gemini extracts skills, pay & duties"]
    RB -->|"LangGraph Send() batches (size = 12)"| B2["extract_batch #N: falls back to JSearch metadata on failure"]
    B1 -->|"operator.add reducer"| NORM["Standardize SKILL_ALIASES, PERIOD_FACTORS & UNITS_PER_USD"]
    B2 -->|"operator.add reducer"| NORM
    NORM --> AGG["aggregate_metrics: demand, disclosure rate, median/IQR, top skills -> JSON & .xlsx"]
    AGG --> END
```

#### Phase 5 — Grounded Market Brief & Exports ([brief.py](talent_scout/brief.py))

```mermaid
flowchart TD
    S(["START"]) --> EV["prepare_evidence: build numbered facts E1..En + programmatic High/Medium/Low tags"]
    EV --> ZERO{"total_analyzed == 0?"}
    ZERO -->|Yes| INSUFF["_build_insufficient_draft (skip LLM)"] --> VAL["validate_brief"]
    ZERO -->|No| DRAFT["draft_brief: Gemini produces BriefDraft citing E1..En"] --> VAL
    VAL --> RV{"route_validation"}
    RV -->|"unknown refs / ungrounded skills / invented pay (attempts < 2)"| DRAFT
    RV -->|"failed / max attempts reached"| FAIL(["END (failed)"])
    RV -->|"valid"| RENDER["render_brief: MarketBrief JSON + Markdown + 1-page PDF (render_brief_pdf)"]
    RENDER --> END(["END"])
```

**Model configuration.** Intake uses `qwen/qwen3.8-27b` through Groq. Planning, posting evaluation, analysis, and brief generation use the Gemini sequence configured in [planning.py](talent_scout/planning.py): `gemini-3.5-flash-lite` → `gemini-3.6-flash` → `gemini-3.1-flash-lite`. Provider availability and quotas can affect which model answers.

## Repository layout

| Path | Purpose |
| --- | --- |
| [`talent_scout/`](talent_scout/) | Python graphs, provider integrations, CLI, and exports |
| [`talent_scout/server.py`](talent_scout/server.py) | FastAPI entry point, run persistence, and browser API |
| [`web/`](web/) | React JSX workspace built with Vite and Tailwind CSS |
| [`flowcharts/`](flowcharts/) | Workflow diagrams and generated LangGraph views |
| [`screenshots/feature-tour/`](screenshots/feature-tour/README.md) | Browser walkthrough and live search captures |

## Run it locally

1. **Create and activate a virtual environment, then install dependencies:**

```powershell
py -3.12 -m venv venv
.\venv\Scripts\activate
pip install -r requirements.txt
```

2. **Configure environment variables:**

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

| Variable | Purpose |
| --- | --- |
| `GROQ_API_KEY` | Enables hiring intake with Groq's `qwen/qwen3.8-27b` model. |
| `GEMINI_API_KEY` | Enables the Gemini steps. `GOOGLE_API_KEY` is accepted as a fallback environment variable. |
| `JSEARCH_API_KEY` | Authorizes calls to the direct JSearch API. A key without a JSearch subscription can return HTTP 403. |

3. **Start the backend (Uvicorn):**

```powershell
uvicorn talent_scout.server:app --reload
```

4. **Start the frontend (in a separate terminal):**

```powershell
cd web
npm run dev
```

Open the local URL printed by Vite (by default [http://127.0.0.1:5173](http://127.0.0.1:5173)).

## API

FastAPI serves the interactive API reference at [localhost:8000/docs](http://127.0.0.1:8000/docs). The browser uses the following endpoints along the main flow.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/runs` | Starts a run from a hiring request. |
| `GET /api/runs/{run_id}` | Gets the current stage, profile, and available results. |
| `POST /api/runs/{run_id}/continue` | Answers a question or submits a plan decision using the current turn ID. |
| `POST /api/runs/{run_id}/reopen-review` | Reopens an approved search plan for further edits before or after fetching. |
| `POST /api/runs/{run_id}/fetch` | Searches using the approved plan. |
| `POST /api/runs/{run_id}/similar-search` | Runs a follow-up search based on selected postings. |
| `GET /api/runs/{run_id}/searches/{search_id}` | Reads current confidence counts and the number of checked pages for an active search. |
| `POST /api/runs/{run_id}/searches/{search_id}/stop` | Requests a stop. The original search request returns the retained postings. |
| `POST /api/runs/{run_id}/analyze` | Analyzes deduplicated postings across the run’s searches. |
| `GET /api/runs/{run_id}/analysis/export.xlsx` | Downloads the analysis workbook. |
| `POST /api/runs/{run_id}/brief` | Generates the structured brief and Markdown. |
| `GET /api/runs/{run_id}/brief/export.pdf` | Downloads the single-page PDF market brief. |
| `GET /api/plans` · `POST /api/plans` | Lists or saves reusable search plans in the workspace sidebar. |
| `DELETE /api/runs/{run_id}` | Deletes a saved run from disk and memory. |

## Next steps

- Replace `InMemorySaver` and local `.runs/` JSON storage with PostgreSQL (`PostgresSaver` and `PostgresStore`) so paused threads and workspace history persist across restarts and multiple workers.
- Move retrieval and parallel batch analysis onto background tasks with Server-Sent Events (SSE) for real-time streaming progress without long blocking HTTP calls.
- Add live FX rates for compensation normalization, additional ATS/job-board connectors alongside JSearch, and direct source-posting drilldowns beside brief figures.
- Add end-to-end Playwright browser regression tests covering HITL pauses, plan edits, and PDF/Excel downloads.
