# Talent Market Scout

**A recruiting research agent that turns a hiring request into a market brief backed by job postings.**

Describe a hire, review the search Scout proposes, and see what comparable employers are advertising. The workspace keeps the conversation, search results, and brief together so you can follow a finding back to its supporting postings.

- **Market evidence:** recent postings, active employers, advertised pay, and frequently requested skills.
- **Recruiter review:** clarify the role, approve the search scope, and inspect why a posting matched.
- **Shareable outputs:** download the analysis as Excel or the brief as JSON and Markdown.

![Talent Market Scout role picker and workspace](screenshots/feature-tour/01-role-picker.png)

## Contents

- [The problem](#the-problem)
- [How a recruiter uses it](#how-a-recruiter-uses-it)
- [System architecture](#system-architecture)
- [The pipeline, stage by stage](#the-pipeline-stage-by-stage)
- [Repository layout](#repository-layout)
- [Run it locally](#run-it-locally)
- [API](#api)
- [CLI and verification](#cli-and-verification)
- [Limits and next steps](#limits-and-next-steps)

## The problem

A recruiter asked to scope a role in a new market has to answer several questions at once. What titles do comparable employers use? How many relevant jobs are visible? Which skills appear most often, and what pay do employers actually disclose? A title search can surface duplicates, loosely related roles, and ads with no salary. Scout makes the search criteria visible and records how much evidence went into the brief.

## How a recruiter uses it

1. **Describe the hire.** Choose a role and location. Try `Engineer` and `Pune, India`, then answer `Build and maintain ETL data pipelines` when Scout asks what the engineer will do. Add or skip preferences such as work setup, currency, and skills.
2. **Approve the plan.** Review the proposed title, variants, location, dates, posting target, and relevance criteria. Edit anything that would change which ads count as comparable. Save the plan if you want to reuse it.
3. **Inspect the results.** Watch the high, medium, and low confidence counts update after each page is classified. Use **Stop search** to keep the collected postings and end the search after the current page. Afterward, check the search rounds and stop reason, filter postings by confidence, or select examples to start a similar search.
4. **Analyze the market.** Compare recent demand, top employers, disclosed pay, and skill frequency. Export the analysis as an Excel workbook.
5. **Generate the brief.** Review the findings, confidence and support counts, recommended title and salary band, hiring outlook, and run notes. Export the brief as JSON or Markdown.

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
| **Brief** | Gemini drafts a Pydantic brief. Python checks evidence references and recommended skills, computes support counts and confidence, and renders Markdown. The validation loop allows one revision. | [brief.py](talent_scout/brief.py) |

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

You need Python 3.12, Node.js 22.12 or later with npm, a Groq API key with access to Qwen 3.8 27B, a Gemini API key, and a direct OpenWeb Ninja key with an active JSearch subscription. The backend calls these providers over HTTPS. The recruiter uses the app from their browser.

From the project root in PowerShell:

```powershell
py -3.12 -m venv .venv
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci --prefix web
npm run build --prefix web
```

Create `.env` only if it does not already exist. Set its values before starting the app.

| Variable | Purpose |
| --- | --- |
| `GROQ_API_KEY` | Enables hiring intake with Groq's `qwen/qwen3.8-27b` model. |
| `GEMINI_API_KEY` | Enables the Gemini steps. `GOOGLE_API_KEY` is accepted as a fallback environment variable. |
| `JSEARCH_API_KEY` | Authorizes calls to the direct JSearch API. A key without a JSearch subscription can return HTTP 403. |

Start FastAPI:

```powershell
.\.venv\Scripts\python.exe -m uvicorn talent_scout.server:app --host 127.0.0.1 --port 8000
```

Open [localhost:8000](http://127.0.0.1:8000). FastAPI serves the built React app. For frontend development, keep Uvicorn on port 8000 and run `npm run dev --prefix web` in another terminal. Vite proxies API calls to Uvicorn.

## API

FastAPI serves the interactive API reference at [localhost:8000/docs](http://127.0.0.1:8000/docs). The browser uses the following endpoints along the main flow.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/runs` | Starts a run from a hiring request. |
| `GET /api/runs/{run_id}` | Gets the current stage, profile, and available results. |
| `POST /api/runs/{run_id}/continue` | Answers a question or submits a plan decision using the current turn ID. |
| `POST /api/runs/{run_id}/fetch` | Searches using the approved plan. |
| `POST /api/runs/{run_id}/similar-search` | Runs a follow-up search based on selected postings. |
| `GET /api/runs/{run_id}/searches/{search_id}` | Reads current confidence counts and the number of checked pages for an active search. |
| `POST /api/runs/{run_id}/searches/{search_id}/stop` | Requests a stop. The original search request returns the retained postings. |
| `POST /api/runs/{run_id}/analyze` | Analyzes deduplicated postings across the run’s searches. |
| `GET /api/runs/{run_id}/analysis/export.xlsx` | Downloads the analysis workbook. |
| `POST /api/runs/{run_id}/brief` | Generates the structured brief and Markdown. |

## CLI and verification

Run these commands in an activated virtual environment, or replace `python` with the virtual environment’s Python executable.

```powershell
python -m talent_scout --intake-only
python -m talent_scout --approve-plan --brief --page-budget 3
python -m talent_scout --search-plan .\plan.json --page-budget 1
python -m talent_scout --analyze-postings .\postings.json --brief
npm run build --prefix web
```

The interactive CLI prints JSON, including the Markdown brief as a string when `--brief` is used. At plan review, enter `approve`, `cancel`, or an edit as JSON, such as `{"date_window_days":45}`. Print the compiled Mermaid graph with `--graph`; combine it with `--fetch`, `--analyze`, or `--brief` to select a later stage.

A low page budget is useful when checking a real JSearch key. The `--intake-only` path can check Groq separately before you run the full workflow.

## Limits and next steps

- JSearch results form a sample of advertised demand. Coverage varies by provider, location, date range, and page budget. Sparse results and provider errors can produce partial results or an insufficient-evidence brief.
- Compensation comes from disclosed posting data. Cross-currency conversions use approximate reference rates, and listings with unclear periods may be excluded from comparable pay statistics. The brief’s outlook is directional because the source data describes postings, not candidate supply.
- Evidence references link findings to their supporting postings. Numeric claims in generated prose and salary recommendations still need manual review before sharing. The validator checks reference IDs and support counts but does not fully verify every generated number or model-extracted salary.
- The current web intake offers a skippable preferences form even when the role and location are clear. The plan approval pause is separate.
- The app is set up as a local workspace. Its file storage and preferences are shared by the running instance. A server restart clears active conversation checkpoints. Keep API keys, local run data, and the assessment PDF out of source control.

The next improvement is to render numeric claims and salary recommendations from computed facts. The brief could then display the source postings alongside each figure, making it easier to review before sharing.
