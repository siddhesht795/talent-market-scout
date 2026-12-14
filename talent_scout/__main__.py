import json
import sys
from argparse import ArgumentParser
from pathlib import Path
from uuid import uuid4

from httpx import TransportError
from langgraph.types import Command

from talent_scout.analysis import analyze_postings, build_analysis_graph
from talent_scout.brief import build_brief_graph, generate_market_brief
from talent_scout.intake import IntakeUnavailable, build_intake_graph, create_extractor
from talent_scout.planning import SearchPlan, build_planning_graph, create_gemini_planner
from talent_scout.retrieval import build_retrieval_graph, collect_postings


def read_message(prompt: str) -> str:
    while not (message := input(prompt).strip()):
        print("Please enter a message.")
    return message


def main() -> int:
    parser = ArgumentParser(description="Capture a hiring request and prepare a job search plan.")
    parser.add_argument("--graph", action="store_true", help="Print the compiled LangGraph as Mermaid.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--intake-only", action="store_true", help="Finish after the local hiring intake.")
    mode.add_argument("--approve-plan", action="store_true", help="Pause for approval or edits to the search plan.")
    mode.add_argument("--search-plan", type=Path, help="Fetch jobs from a saved search-plan JSON file.")
    mode.add_argument("--analyze-postings", type=Path, help="Analyze a saved Box 3 job-postings JSON file.")
    parser.add_argument("--fetch", action="store_true", help="Fetch jobs once the search plan is ready.")
    parser.add_argument("--analyze", action="store_true", help="Run Box 4 market analysis on fetched postings.")
    parser.add_argument("--brief", action="store_true", help="Generate Box 5 market brief (JSON + Markdown).")
    parser.add_argument("--page-budget", type=int, default=9, choices=range(1, 21), metavar="1–20")
    args = parser.parse_args()
    if args.intake_only and (args.fetch or args.analyze or args.brief):
        parser.error("--fetch, --analyze, and --brief require a search plan.")

    try:
        if args.graph and args.brief:
            print(build_brief_graph().get_graph().draw_mermaid())
            return 0
        if args.graph and (args.analyze or args.analyze_postings):
            print(build_analysis_graph().get_graph().draw_mermaid())
            return 0
        if args.graph and (args.fetch or args.search_plan):
            print(build_retrieval_graph().get_graph().draw_mermaid())
            return 0
        if args.analyze_postings:
            data = json.loads(args.analyze_postings.read_text(encoding="utf-8-sig"))
            job_search = data.get("job_search", data) if isinstance(data, dict) else data
            analysis = analyze_postings(job_search)
            if args.brief:
                output = {
                    "market_analysis": analysis,
                    "market_brief": generate_market_brief(
                        request=data.get("original_request", "") if isinstance(data, dict) else "",
                        profile=data.get("profile", {}) if isinstance(data, dict) else {},
                        clarifications=data.get("clarifications", []) if isinstance(data, dict) else [],
                        search_plan=data.get("search_plan", {}) if isinstance(data, dict) else {},
                        analysis=analysis,
                    ),
                }
                print(json.dumps(output, indent=2, ensure_ascii=False))
                return 0
            print(json.dumps(analysis, indent=2, ensure_ascii=False))
            return 0
        if args.search_plan:
            data = json.loads(args.search_plan.read_text(encoding="utf-8-sig"))
            plan = SearchPlan.model_validate(data.get("search_plan", data) if isinstance(data, dict) else data)
            job_search = collect_postings(plan, args.page_budget)
            if args.brief:
                analysis = analyze_postings(job_search)
                brief = generate_market_brief(
                    request=data.get("original_request", plan.primary_title) if isinstance(data, dict) else plan.primary_title,
                    profile=data.get("profile", {}) if isinstance(data, dict) else {},
                    clarifications=data.get("clarifications", []) if isinstance(data, dict) else [],
                    search_plan=plan.model_dump(mode="json"),
                    analysis=analysis,
                )
                print(json.dumps({"job_search": job_search, "market_analysis": analysis, "market_brief": brief}, indent=2, ensure_ascii=False))
                return 0
            result = analyze_postings(job_search) if args.analyze else job_search
            print(json.dumps(result, indent=2, ensure_ascii=False))
            return 0
        extract = create_extractor()
        if args.intake_only:
            graph = build_intake_graph(extract)
        else:
            graph = build_planning_graph(extract, create_gemini_planner(), require_approval=args.approve_plan)
        if args.graph:
            print(graph.get_graph().draw_mermaid())
            return 0

        request = read_message("Describe the hire: ")
        config = {"configurable": {"thread_id": str(uuid4())}}
        result = graph.invoke({"original_request": request, "latest_message": request}, config)
        while pauses := result.get("__interrupt__"):
            pause = pauses[0].value
            if plan := pause.get("search_plan"):
                print(json.dumps(plan, indent=2, ensure_ascii=False))
            if error := pause.get("error"):
                print(error)
            answer = read_message(f"{pause['question']}\n> ")
            result = graph.invoke(Command(resume=answer), config)
        job_search = None
        market_analysis = None
        market_brief = None
        if (args.fetch or args.analyze or args.brief) and result.get("planning_status") == "ready":
            job_search = collect_postings(SearchPlan.model_validate(result["search_plan"]), args.page_budget)
            if args.analyze or args.brief:
                currency = (result.get("profile") or {}).get("reporting_currency")
                market_analysis = analyze_postings(job_search, reporting_currency=currency)
            if args.brief:
                market_brief = generate_market_brief(
                    request=result["original_request"],
                    profile=result.get("profile", {}),
                    clarifications=result.get("clarifications", []),
                    search_plan=result["search_plan"],
                    analysis=market_analysis,
                )
    except (EOFError, KeyboardInterrupt):
        print("\nIntake ended.", file=sys.stderr)
        return 1
    except TransportError:
        print("Could not reach the model provider. Try again.", file=sys.stderr)
        return 1
    except (IntakeUnavailable, OSError, ValueError) as error:
        print(f"Intake failed: {error}", file=sys.stderr)
        return 1

    output = {key: result[key] for key in ("original_request", "profile", "status", "blocking_field")}
    output["clarifications"] = result.get("clarifications", [])
    for key in ("planning_status", "search_plan", "planner_model", "planning_error"):
        if key in result and result[key] is not None:
            output[key] = result[key]
    if job_search is not None:
        output["job_search"] = job_search
    if market_analysis is not None:
        output["market_analysis"] = market_analysis
    if market_brief is not None:
        output["market_brief"] = market_brief
    print(json.dumps(output, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
