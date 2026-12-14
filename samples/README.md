# Sample Runs

Two live end-to-end runs executed through the Talent Market Scout pipeline (Groq intake → Gemini search planning & review → JSearch tool-calling retrieval → LangGraph `Send` batch analysis → validated brief):

| Folder | Scenario | Clarifying Questions Asked | Output Artifacts |
|---|---|---|---|
| [`clear-request/`](clear-request/) | Clear request: `"Data Analyst in Bangalore, India"` (Mid-level, Hybrid preferred, INR, SQL/Python/Tableau) | None (`clarifications: []`) | [`brief.json`](clear-request/brief.json), [`brief.md`](clear-request/brief.md), [`brief.pdf`](clear-request/brief.pdf), [`run_summary.json`](clear-request/run_summary.json) |
| [`ambiguous-request/`](ambiguous-request/) | Ambiguous request: `"Engineer in Texas, USA"` (Senior, Remote preferred, USD, Python/SQL/AWS) | **1 question (`role`)**: *"What specific job title is this for, or what will they spend most of their time doing?"* → *"Build scalable backend APIs and distributed data pipelines in Python"* | [`brief.json`](ambiguous-request/brief.json), [`brief.md`](ambiguous-request/brief.md), [`brief.pdf`](ambiguous-request/brief.pdf), [`run_summary.json`](ambiguous-request/run_summary.json) |
