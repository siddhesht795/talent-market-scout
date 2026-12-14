# Boxes 1 and 2 — Hiring intake and search planning

This flowchart follows the current web and CLI implementation from the first recruiter message to the search plan.

```mermaid
flowchart TD
    A["Recruiter describes the hire in chat or CLI"] --> B["Start a LangGraph run with its own thread ID"]

    subgraph INTAKE["Box 1 · Hiring intake"]
        C{"Waiting for a location,<br/>with a direct place-name reply?"}
        C -->|Yes| D["Take the location from the reply"]
        C -->|No| E["Llama extracts updates from the latest message,<br/>using the saved profile and pending question"]
        E --> F["Check the updates against the message<br/>and apply explicit requirements and preferences"]
        D --> G["Merge updates into the saved profile<br/>and validate it with Pydantic"]
        F --> G
        G --> H{"Role and location usable,<br/>with no remaining blocker?"}
        H -->|No| I{"Fewer than three<br/>questions answered?"}
        I -->|Yes| J["Ask a targeted question and pause"]
        J --> K["Resume the same thread and log the reply"]
        K --> C
        I -->|No| L["Finish with an incomplete hiring profile"]
    end

    subgraph PLANNING["Box 2 · Search planning"]
        M["Ask Gemini for a primary title, close variants,<br/>and criteria for judging the work described in an ad"]
        M --> N{"Gemini response"}
        N -->|Quota or model unavailable| O{"Another configured model available?"}
        O -->|Yes| M
        O -->|No| P["Finish with a planning error"]
        N -->|Other API error| P
        N -->|Draft returned| Q["Validate the draft and check titles and criteria"]
        Q -->|Invalid| R{"Repair already attempted?"}
        R -->|"No, pass the validation issue back"| M
        R -->|Yes| P
        Q -->|Valid| S["Build the plan with the recruiter's constraints<br/>and the initial scope, target, and broadening options"]
        S --> T{"Approval enabled?"}
        T -->|No| U["Search plan ready"]
        T -->|Yes| V["Pause and show the draft"]
        V -->|Approve| U
        V -->|Cancel| W["Finish with the plan cancelled"]
        V -->|Edit| X{"Edits valid?"}
        X -->|No, show the issue| V
        X -->|"Yes, save edited scope and retain original"| U
    end

    B --> C
    H -->|"Yes, pass the validated hiring profile"| M
```

## Example run

1. **“Engineer, senior level”** starts the intake. Box 1 asks what work the person will do.
2. **“Build ETL pipelines. Onsite only. SQL is required.”** resolves the role. Box 1 asks where to search.
3. **“Pune”** completes the hiring profile. Box 2 can suggest **Senior Data Engineer**, along with variants such as **ETL Engineer**.
4. The draft starts with **Pune, past 30 days**, a target of **30 relevant postings**, and the option to try similar titles or a longer date window later. The web chat shows the draft for approval. In the CLI, `--approve-plan` enables that pause.
5. An approved edit to **45 days** sets the active search window to 45 days and keeps the original 30-day window on record. The web app offers the resulting plan as a JSON download.

Each intake or review pause resumes on the same LangGraph thread. The Gemini fallback order is `gemini-3.5-flash-lite`, `gemini-3.6-flash`, then `gemini-3.1-flash-lite`. Switching models after a quota or availability error is separate from the one allowed repair of an invalid draft.

[Generated LangGraph node diagram](box2-langgraph.md)
