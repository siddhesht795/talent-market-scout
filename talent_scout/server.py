import inspect
import json
import os
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from threading import Event, Lock
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from httpx import TransportError
from langgraph.store.memory import InMemoryStore
from langgraph.types import Command
from pydantic import BaseModel, Field, StringConstraints, ValidationError

from talent_scout.analysis import analyze_postings, export_analysis_excel
from talent_scout.brief import generate_market_brief, render_brief_pdf
from talent_scout.intake import (
    BROAD_TITLES,
    IntakeResponseError,
    IntakeUnavailable,
    OptionalDetails,
    Text,
    create_extractor,
)
from talent_scout.planning import (
    PlanEdit,
    PlanningUnavailable,
    SearchPlan,
    SearchScope,
    build_planning_graph,
    create_gemini_planner,
    refine_plan_from_postings,
)
from talent_scout.retrieval import ModelUnavailable, _url_key, collect_postings


Message = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
WEB_DIST = Path(__file__).resolve().parents[1] / "web" / "dist"
RUNS_DIR = Path(__file__).resolve().parents[1] / ".runs"
CURATED_LOCATIONS = [
    "Bangalore, India",
    "Bengaluru, India",
    "Pune, India",
    "Mumbai, India",
    "Hyderabad, India",
    "Chennai, India",
    "Delhi NCR, India",
    "Gurugram, India",
    "Noida, India",
    "Kolkata, India",
    "India",
    "New York, USA",
    "San Francisco, USA",
    "Austin, USA",
    "Seattle, USA",
    "Boston, USA",
    "Chicago, USA",
    "Texas, USA",
    "California, USA",
    "United States",
    "London, UK",
    "Manchester, UK",
    "United Kingdom",
    "Toronto, Canada",
    "Vancouver, Canada",
    "Singapore",
    "Berlin, Germany",
    "Munich, Germany",
    "Sydney, Australia",
    "Melbourne, Australia",
]


class StartRequest(BaseModel):
    message: Message


class ContinueRequest(BaseModel):
    turn: str
    action: Literal["answer", "optional", "approve", "cancel", "edit", "retry"]
    message: Message | None = None
    edits: PlanEdit | None = None
    optional: OptionalDetails | None = None


class FetchRequest(BaseModel):
    page_budget: int | None = Field(default=None, ge=1, le=50, strict=True)
    geography: Text | None = None
    search_id: UUID | None = None


class ImportPlanRequest(BaseModel):
    plan: dict


class SimilarSearchRequest(BaseModel):
    posting_ids: list[str] = Field(min_length=1, max_length=10)
    target_postings: int = Field(default=15, ge=1, le=100, strict=True)
    note: str | None = None
    search_id: UUID | None = None


@dataclass
class ActiveSearch:
    stop: Event = field(default_factory=Event)
    progress: dict = field(default_factory=lambda: {
        "pages_fetched": 0,
        "counts": dict.fromkeys(("clear", "possible", "unrelated"), 0),
    })


def create_app(
    graph=None,
    collect=None,
    analyze=None,
    brief_generator=None,
    refine=None,
    store_dir: Path | None = None,
) -> FastAPI:
    app = FastAPI(title="Talent Market Scout")
    cors_env = os.getenv("CORS_ORIGINS", "*").strip()
    allow_origins = [origin.strip() for origin in cors_env.split(",") if origin.strip()] if cors_env else ["*"]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allow_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    if store_dir is None and graph is None:
        store_dir = RUNS_DIR
    store = InMemoryStore()
    prefs_path = (store_dir / "preferences.json") if store_dir is not None else None
    plans_path = (store_dir / "saved_plans.json") if store_dir is not None else None
    saved_plans_store: list[dict] = []
    if plans_path and plans_path.is_file():
        try:
            loaded_plans = json.loads(plans_path.read_text(encoding="utf-8"))
            if isinstance(loaded_plans, list):
                saved_plans_store = [item for item in loaded_plans if isinstance(item, dict) and item.get("plan")]
        except (OSError, ValueError):
            pass
    if prefs_path and prefs_path.is_file():
        try:
            saved_prefs = json.loads(prefs_path.read_text(encoding="utf-8"))
            if isinstance(saved_prefs, dict):
                store.put(("preferences", "default"), "hiring", saved_prefs)
        except (OSError, ValueError):
            pass
    if graph is None:
        graph = build_planning_graph(
            create_extractor(),
            create_gemini_planner(),
            require_approval=True,
            collect_optional=True,
            store=store,
        )
    if collect is None:
        collect = collect_postings
    collect_params = inspect.signature(collect).parameters
    if analyze is None:
        analyze = analyze_postings
    if brief_generator is None:
        brief_generator = generate_market_brief
    if refine is None:
        refine = refine_plan_from_postings
    locks = tuple(Lock() for _ in range(16))
    retrievals: dict[UUID, dict] = {}
    analyses: dict[UUID, dict] = {}
    briefs: dict[UUID, dict] = {}
    restored_states: dict[UUID, dict] = {}
    cached_runs: dict[UUID, dict] = {}
    deleted_runs: set[UUID] = set()
    active_searches: dict[tuple[UUID, UUID], ActiveSearch] = {}
    active_search_lock = Lock()

    @contextmanager
    def track_search(run_id: UUID, search_id: UUID | None):
        if search_id is None:
            yield {}
            return

        key = (run_id, search_id)
        search = ActiveSearch()
        with active_search_lock:
            active_searches[key] = search

        def publish(progress: dict):
            with active_search_lock:
                search.progress = progress

        try:
            yield {"on_progress": publish, "should_stop": search.stop.is_set}
        finally:
            with active_search_lock:
                active_searches.pop(key, None)

    def search_progress(run_id: UUID, search_id: UUID, *, stop: bool = False) -> dict:
        # The original search request holds the run lock while it is working.
        # Progress and stop requests use their own lock so they can respond immediately.
        with active_search_lock:
            search = active_searches.get((run_id, search_id))
            if search is None:
                raise HTTPException(404, "This search is no longer active.")
            if stop:
                search.stop.set()
            return {**search.progress, "stopping": search.stop.is_set()}

    def config(run_id: UUID) -> dict:
        return {"configurable": {"thread_id": str(run_id)}}

    def run_summary(data: dict) -> dict:
        plan = data.get("plan") or {}
        job_search = data.get("job_search") or {}
        return {
            "id": data["id"],
            "title": plan.get("primary_title") or (data.get("profile") or {}).get("requested_title") or data["request"],
            "geography": job_search.get("geography") or (plan.get("scope") or {}).get("geography"),
            "postings_count": len(job_search.get("postings", [])),
            "clear_count": (job_search.get("counts") or {}).get("clear", 0),
            "has_analysis": bool(data.get("market_analysis")),
            "has_brief": bool(data.get("market_brief")),
            "updated_at": data.get("updated_at") or "",
        }

    def persist_run(run_id: UUID, data: dict) -> dict:
        if data.get("phase") != "ready":
            return data
        record = {**data, "updated_at": datetime.now(UTC).isoformat()}
        cached_runs[run_id] = record
        if store_dir is not None:
            store_dir.mkdir(parents=True, exist_ok=True)
            path = store_dir / f"{run_id}.json"
            tmp = store_dir / f"{run_id}.json.tmp"
            tmp.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
            tmp.replace(path)
        return data

    def load_saved_run(run_id: UUID) -> dict | None:
        if run_id in restored_states:
            return restored_states[run_id]
        if store_dir is None:
            return None
        path = store_dir / f"{run_id}.json"
        if not path.is_file():
            return None
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        state = {
            "original_request": data["request"],
            "profile": data.get("profile", {}),
            "clarifications": data.get("clarifications", []),
            "blocking_field": data.get("blocking_field"),
            "planning_status": "ready",
            "search_plan": data.get("plan"),
        }
        restored_states[run_id] = state
        if data.get("job_search") is not None:
            retrievals[run_id] = data["job_search"]
        if data.get("market_analysis") is not None:
            analyses[run_id] = data["market_analysis"]
        if data.get("market_brief") is not None:
            briefs[run_id] = data["market_brief"]
        cached_runs[run_id] = data
        return state

    def list_saved_runs() -> list[dict]:
        by_id: dict[str, dict] = {str(rid): run_summary(data) for rid, data in cached_runs.items()}
        if store_dir is not None and store_dir.is_dir():
            for path in store_dir.glob("*.json"):
                if path.name in ("preferences.json", "saved_plans.json"):
                    continue
                try:
                    data = json.loads(path.read_text(encoding="utf-8"))
                    if data.get("phase") == "ready" and data.get("id"):
                        by_id.setdefault(data["id"], run_summary(data))
                except (OSError, ValueError):
                    continue
        return sorted(by_id.values(), key=lambda item: item.get("updated_at", ""), reverse=True)[:20]

    def sync_saved_plans_to_disk():
        if plans_path is None:
            return
        plans_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = plans_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(saved_plans_store, ensure_ascii=False), encoding="utf-8")
        tmp.replace(plans_path)

    def current_preferences() -> dict:
        item = store.get(("preferences", "default"), "hiring")
        return dict(item.value) if item and isinstance(item.value, dict) else {}

    def sync_preferences_to_disk():
        if prefs_path is None:
            return
        prefs = current_preferences()
        if prefs:
            prefs_path.parent.mkdir(parents=True, exist_ok=True)
            prefs_path.write_text(json.dumps(prefs, ensure_ascii=False), encoding="utf-8")

    def invoke(payload, run_config):
        try:
            graph.invoke(payload, run_config)
        except IntakeUnavailable as error:
            raise HTTPException(503, str(error)) from None
        except IntakeResponseError as error:
            raise HTTPException(502, str(error)) from None
        except TransportError:
            raise HTTPException(503, "Could not reach the model provider. Try again.") from None
        except ValueError:
            raise HTTPException(502, "The model response could not be read. Try again.") from None

    def snapshot(run_id: UUID):
        if run_id in deleted_runs:
            raise HTTPException(404, "This session has expired. Start a new request.")
        saved = graph.get_state(config(run_id))
        if not saved.values:
            if restored := load_saved_run(run_id):
                return restored, None, None
            raise HTTPException(404, "This session has expired. Start a new request.")
        pause = next((item for task in saved.tasks for item in task.interrupts), None)
        unfinished = saved.config["configurable"]["checkpoint_id"] if saved.next and not pause else None
        return saved.values, pause, unfinished

    def present(run_id: UUID, state: dict, pause, unfinished: str | None) -> dict:
        payload = pause.value if pause else {}
        plan = state.get("search_plan")
        if pause:
            if "search_plan" in payload:
                phase = "review"
            elif payload.get("kind") == "optional_details":
                phase = "optional_details"
            else:
                phase = "clarification"
        elif unfinished:
            phase = "retry"
        else:
            phase = state.get("planning_status", state.get("status"))
        return {
            "id": str(run_id),
            "phase": phase,
            "turn": pause.id if pause else unfinished,
            "request": state["original_request"],
            "profile": state.get("profile", {}),
            "clarifications": state.get("clarifications", []),
            "question": payload.get("question") if phase in ("clarification", "optional_details") else None,
            "blocking_field": state.get("blocking_field"),
            "remembered_preferences": payload.get("remembered_preferences") if phase == "optional_details" else None,
            "plan": plan if phase in ("review", "ready") else None,
            "job_search": retrievals.get(run_id) if phase == "ready" else None,
            "market_analysis": analyses.get(run_id) if phase == "ready" else None,
            "market_brief": briefs.get(run_id) if phase == "ready" else None,
            "error": payload.get("error") or state.get("planning_error"),
        }

    @app.get("/api/meta")
    def meta():
        return {
            "broad_roles": sorted(title.title() for title in BROAD_TITLES),
            "locations": CURATED_LOCATIONS,
            "preferences": current_preferences(),
        }

    @app.get("/api/runs")
    def list_runs():
        return {"runs": list_saved_runs()}

    @app.get("/api/plans")
    def list_plans():
        return {"plans": list(saved_plans_store)}

    @app.post("/api/plans", status_code=201)
    def save_plan(body: ImportPlanRequest):
        raw = body.plan.get("search_plan", body.plan) if isinstance(body.plan, dict) else body.plan
        try:
            plan = SearchPlan.model_validate(raw)
        except ValidationError as error:
            issues = ", ".join(issue["msg"] for issue in error.errors())
            raise HTTPException(422, f"Invalid search plan JSON: {issues}") from None
        plan_data = plan.model_dump(mode="json")
        now = datetime.now(UTC).isoformat()
        existing = next((item for item in saved_plans_store if item.get("plan") == plan_data), None)
        entry = {
            "id": existing["id"] if existing else str(uuid4()),
            "title": plan.primary_title,
            "geography": plan.scope.geography,
            "updated_at": now,
            "plan": plan_data,
        }
        saved_plans_store[:] = [entry, *(item for item in saved_plans_store if item["id"] != entry["id"])][:30]
        sync_saved_plans_to_disk()
        return {"saved": entry, "plans": list(saved_plans_store)}

    @app.post("/api/runs", status_code=201)
    def start(body: StartRequest):
        run_id = uuid4()
        invoke({"original_request": body.message, "latest_message": body.message}, config(run_id))
        return persist_run(run_id, present(run_id, *snapshot(run_id)))

    @app.post("/api/runs/import-plan", status_code=201)
    def import_plan(body: ImportPlanRequest):
        raw = body.plan.get("search_plan", body.plan) if isinstance(body.plan, dict) else body.plan
        try:
            plan = SearchPlan.model_validate(raw)
        except ValidationError as error:
            issues = ", ".join(issue["msg"] for issue in error.errors())
            raise HTTPException(422, f"Invalid search plan JSON: {issues}") from None
        run_id = uuid4()
        profile = {
            "requested_title": plan.primary_title,
            "primary_responsibility": None,
            "search_geography": plan.scope.geography,
            "seniority": plan.constraints.seniority,
            "work_setup": plan.constraints.work_setup,
            "work_setup_importance": plan.constraints.work_setup_importance,
            "must_have_skills": plan.constraints.must_have_skills,
            "preferred_skills": plan.constraints.preferred_skills,
            "reporting_currency": current_preferences().get("reporting_currency"),
        }
        state = {
            "original_request": f"{plan.primary_title} in {plan.scope.geography}",
            "profile": profile,
            "clarifications": [],
            "blocking_field": None,
            "planning_status": "ready",
            "search_plan": plan.model_dump(mode="json"),
        }
        restored_states[run_id] = state
        return persist_run(run_id, present(run_id, state, None, None))

    @app.get("/api/runs/{run_id}")
    def read(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            return present(run_id, *snapshot(run_id))

    @app.delete("/api/runs/{run_id}")
    def delete_run(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            path = (store_dir / f"{run_id}.json") if store_dir is not None else None
            existed = (
                run_id in cached_runs
                or run_id in restored_states
                or (path is not None and path.is_file())
                or bool(graph.get_state(config(run_id)).values)
            )
            if not existed or run_id in deleted_runs:
                raise HTTPException(404, "Saved run not found.")
            deleted_runs.add(run_id)
            cached_runs.pop(run_id, None)
            restored_states.pop(run_id, None)
            retrievals.pop(run_id, None)
            analyses.pop(run_id, None)
            briefs.pop(run_id, None)
            if path is not None:
                path.unlink(missing_ok=True)
            return {"deleted": str(run_id), "runs": list_saved_runs()}

    @app.post("/api/runs/{run_id}/continue")
    def resume(run_id: UUID, body: ContinueRequest):
        with locks[run_id.int % len(locks)]:
            _, pause, unfinished = snapshot(run_id)
            if unfinished and unfinished == body.turn and body.action == "retry":
                invoke(None, config(run_id))
                return persist_run(run_id, present(run_id, *snapshot(run_id)))
            if not pause or pause.id != body.turn:
                raise HTTPException(409, "This step has already changed. Reload the current step.")
            review = "search_plan" in pause.value
            optional_step = pause.value.get("kind") == "optional_details"
            if review and body.action in ("approve", "cancel"):
                answer = body.action
            elif review and body.action == "edit" and body.edits:
                answer = json.dumps(body.edits.model_dump(exclude_unset=True))
            elif optional_step and body.action == "optional":
                payload = body.optional.model_dump(exclude_none=True) if body.optional else {}
                answer = json.dumps(payload) if payload else "skip"
            elif optional_step and body.action == "answer" and body.message:
                answer = body.message
            elif not review and not optional_step and body.action == "answer" and body.message:
                answer = body.message
            else:
                raise HTTPException(422, "Choose an action for the current step.")
            invoke(Command(resume=answer), config(run_id))
            sync_preferences_to_disk()
            return persist_run(run_id, present(run_id, *snapshot(run_id)))

    @app.post("/api/runs/{run_id}/reopen-review")
    def reopen_review(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready" or not state.get("search_plan"):
                raise HTTPException(409, "Only an approved search plan can be reopened for review.")
            saved = graph.get_state(config(run_id))
            if saved.values:
                graph.update_state(config(run_id), {"planning_status": "drafted"}, as_node="draft_search_plan")
            else:
                graph.update_state(
                    config(run_id),
                    {**state, "planning_status": "drafted"},
                    as_node="draft_search_plan",
                )
            invoke(None, config(run_id))
            return present(run_id, *snapshot(run_id))

    @app.get("/api/runs/{run_id}/searches/{search_id}")
    def read_search_progress(run_id: UUID, search_id: UUID, response: Response):
        response.headers["Cache-Control"] = "no-store"
        return search_progress(run_id, search_id)

    @app.post("/api/runs/{run_id}/searches/{search_id}/stop")
    def stop_search(run_id: UUID, search_id: UUID):
        return search_progress(run_id, search_id, stop=True)

    @app.post("/api/runs/{run_id}/fetch")
    def fetch_jobs(run_id: UUID, body: FetchRequest):
        with locks[run_id.int % len(locks)], track_search(run_id, body.search_id) as controls:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready" or not state.get("search_plan"):
                raise HTTPException(409, "Approve the search plan before fetching job postings.")
            plan = SearchPlan.model_validate(state["search_plan"])
            if body.geography:
                plan = plan.model_copy(
                    update={"scope": SearchScope(geography=body.geography, date_window_days=plan.scope.date_window_days)}
                )
            try:
                result = collect(plan, body.page_budget, **{
                    key: value for key, value in controls.items() if key in collect_params
                })
            except (TransportError, ModelUnavailable) as error:
                detail = str(error) if isinstance(error, ModelUnavailable) and str(error) else "Could not reach the job search services. Try again."
                raise HTTPException(503, detail) from None
            except ValueError:
                raise HTTPException(502, "Job search returned an unreadable response. Try again.") from None
            retrievals[run_id] = {
                "geography": plan.scope.geography,
                "follow_up_searches": [],
                **result,
            }
            analyses.pop(run_id, None)
            briefs.pop(run_id, None)
            return persist_run(run_id, present(run_id, state, pause, unfinished))

    @app.get("/api/runs/{run_id}/brief/export.pdf")
    def export_brief_pdf(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready":
                raise HTTPException(409, "Approve the search plan before exporting the brief.")
            market_brief = briefs.get(run_id)
            if not market_brief or not market_brief.get("brief"):
                raise HTTPException(409, "Generate the market brief before exporting PDF.")
            try:
                pdf_bytes = render_brief_pdf(market_brief["brief"])
            except ValidationError:
                raise HTTPException(422, "Stored market brief cannot be rendered as PDF.") from None
            return Response(
                content=pdf_bytes,
                media_type="application/pdf",
                headers={"Content-Disposition": 'attachment; filename="talent-scout-market-brief.pdf"'},
            )

    def _combined_job_search(job_search: dict) -> dict:
        rows = []
        seen_ids: set[str] = set()
        seen_urls: set[str] = set()
        notes = list(job_search.get("notes") or [])
        pages_fetched = job_search.get("pages_fetched", 0)
        rounds = list(job_search.get("rounds") or [])
        sources = [job_search, *(job_search.get("follow_up_searches") or [])]
        for idx, source in enumerate(sources):
            if idx > 0:
                pages_fetched += source.get("pages_fetched", 0)
                rounds.extend(source.get("rounds") or [])
                notes.extend(source.get("notes") or [])
            for row in source.get("postings", []):
                pid = row["posting"]["id"]
                url = _url_key(row["posting"].get("apply_url"))
                if pid in seen_ids or (url and url in seen_urls):
                    continue
                seen_ids.add(pid)
                if url:
                    seen_urls.add(url)
                rows.append(row)
        counts = dict.fromkeys(("clear", "possible", "unrelated"), 0)
        for row in rows:
            counts[row["match"]["tier"]] += 1
        return {
            **job_search,
            "pages_fetched": pages_fetched,
            "rounds": rounds,
            "notes": list(dict.fromkeys(notes)),
            "counts": counts,
            "postings": rows,
        }

    @app.post("/api/runs/{run_id}/similar-search")
    def similar_search(run_id: UUID, body: SimilarSearchRequest):
        with locks[run_id.int % len(locks)], track_search(run_id, body.search_id) as controls:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready" or not state.get("search_plan"):
                raise HTTPException(409, "Approve the search plan before searching similar postings.")
            job_search = retrievals.get(run_id)
            if not job_search:
                raise HTTPException(409, "Fetch job postings before running a similar-role search.")
            combined = _combined_job_search(job_search)
            wanted = set(body.posting_ids)
            selected = [row for row in combined["postings"] if row["posting"]["id"] in wanted]
            if not selected:
                raise HTTPException(422, "Select at least one collected posting to guide the search.")
            seen_ids = {row["posting"]["id"] for row in combined["postings"]}
            seen_urls = {url for row in combined["postings"] if (url := _url_key(row["posting"].get("apply_url")))}
            base_plan = SearchPlan.model_validate(state["search_plan"])
            try:
                refined_plan = refine(base_plan, selected, target_postings=body.target_postings, note=body.note)
                options = {**controls, "exclude_ids": seen_ids, "exclude_urls": seen_urls}
                result = collect(refined_plan, None, **{
                    key: value for key, value in options.items() if key in collect_params
                })
            except (PlanningUnavailable, ModelUnavailable, TransportError) as error:
                detail = str(error) if str(error) else "Could not complete the similar-jobs search. Try again."
                raise HTTPException(503, detail) from None
            except ValueError:
                raise HTTPException(502, "Similar-jobs search returned an unreadable response. Try again.") from None

            new_rows = []
            for row in result.get("postings", []):
                pid = row["posting"]["id"]
                url = _url_key(row["posting"].get("apply_url"))
                if pid in seen_ids or (url and url in seen_urls):
                    continue
                seen_ids.add(pid)
                if url:
                    seen_urls.add(url)
                new_rows.append(row)
            new_counts = dict.fromkeys(("clear", "possible", "unrelated"), 0)
            for row in new_rows:
                new_counts[row["match"]["tier"]] += 1

            follow_ups = list(job_search.get("follow_up_searches") or [])
            follow_ups.append({
                "id": str(uuid4()),
                "selected_postings": [
                    {"id": row["posting"]["id"], "title": row["posting"]["title"], "employer": row["posting"].get("employer")}
                    for row in selected
                ],
                "note": body.note,
                "refined_title": refined_plan.primary_title,
                "target_postings": body.target_postings,
                "geography": refined_plan.scope.geography,
                "plan": refined_plan.model_dump(mode="json"),
                "stop_reason": result.get("stop_reason"),
                "pages_fetched": result.get("pages_fetched", 0),
                "rounds": result.get("rounds", []),
                "notes": result.get("notes", []),
                "counts": new_counts,
                "postings": new_rows,
            })
            # Keep original job_search postings and counts untouched so earlier chat messages stay immutable.
            retrievals[run_id] = {
                **job_search,
                "follow_up_searches": follow_ups,
            }
            analyses.pop(run_id, None)
            briefs.pop(run_id, None)
            return persist_run(run_id, present(run_id, state, pause, unfinished))

    @app.get("/api/runs/{run_id}/brief/export.pdf")
    def export_brief_pdf(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready":
                raise HTTPException(409, "Approve the search plan before exporting the brief.")
            market_brief = briefs.get(run_id)
            if not market_brief or not market_brief.get("brief"):
                raise HTTPException(409, "Generate the market brief before exporting PDF.")
            try:
                pdf_bytes = render_brief_pdf(market_brief["brief"])
            except ValidationError:
                raise HTTPException(422, "Stored market brief cannot be rendered as PDF.") from None
            return Response(
                content=pdf_bytes,
                media_type="application/pdf",
                headers={"Content-Disposition": 'attachment; filename="talent-scout-market-brief.pdf"'},
            )

    @app.post("/api/runs/{run_id}/analyze")
    def analyze_jobs(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready":
                raise HTTPException(409, "Approve the search plan before analyzing job postings.")
            job_search = retrievals.get(run_id)
            if not job_search:
                raise HTTPException(409, "Fetch job postings before running market analysis.")
            currency = (state.get("profile") or {}).get("reporting_currency") or current_preferences().get("reporting_currency")
            try:
                analyses[run_id] = analyze(_combined_job_search(job_search), reporting_currency=currency)
            except (TransportError, ModelUnavailable) as error:
                detail = str(error) if isinstance(error, ModelUnavailable) and str(error) else "Could not complete market analysis. Try again."
                raise HTTPException(503, detail) from None
            except ValueError:
                raise HTTPException(502, "Market analysis returned an unreadable response. Try again.") from None
            briefs.pop(run_id, None)
            return persist_run(run_id, present(run_id, state, pause, unfinished))

    @app.get("/api/runs/{run_id}/brief/export.pdf")
    def export_brief_pdf(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready":
                raise HTTPException(409, "Approve the search plan before exporting the brief.")
            market_brief = briefs.get(run_id)
            if not market_brief or not market_brief.get("brief"):
                raise HTTPException(409, "Generate the market brief before exporting PDF.")
            try:
                pdf_bytes = render_brief_pdf(market_brief["brief"])
            except ValidationError:
                raise HTTPException(422, "Stored market brief cannot be rendered as PDF.") from None
            return Response(
                content=pdf_bytes,
                media_type="application/pdf",
                headers={"Content-Disposition": 'attachment; filename="talent-scout-market-brief.pdf"'},
            )

    @app.get("/api/runs/{run_id}/analysis/export.xlsx")
    def export_analysis_xlsx(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready":
                raise HTTPException(409, "Approve the search plan before exporting analysis.")
            analysis = analyses.get(run_id)
            if not analysis:
                raise HTTPException(409, "Run market analysis before exporting Excel.")
            plan = state.get("search_plan") or {}
            role = plan.get("primary_title") or (state.get("profile") or {}).get("requested_title") or ""
            location = (plan.get("scope") or {}).get("geography") or (state.get("profile") or {}).get("search_geography") or ""
            xlsx = export_analysis_excel(analysis, role=role, location=location)
            return Response(
                content=xlsx,
                media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                headers={"Content-Disposition": 'attachment; filename="talent-scout-market-analysis.xlsx"'},
            )

    @app.post("/api/runs/{run_id}/brief")
    def draft_brief(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready" or not state.get("search_plan"):
                raise HTTPException(409, "Approve the search plan before generating a market brief.")
            analysis = analyses.get(run_id)
            if not analysis:
                raise HTTPException(409, "Run market analysis before generating the market brief.")
            try:
                briefs[run_id] = brief_generator(
                    request=state["original_request"],
                    profile=state.get("profile", {}),
                    clarifications=state.get("clarifications", []),
                    search_plan=state["search_plan"],
                    analysis=analysis,
                )
            except (TransportError, ModelUnavailable) as error:
                detail = str(error) if isinstance(error, ModelUnavailable) and str(error) else "Could not generate the market brief. Try again."
                raise HTTPException(503, detail) from None
            except ValueError:
                raise HTTPException(502, "Market brief could not be validated. Try again.") from None
            return persist_run(run_id, present(run_id, state, pause, unfinished))

    @app.get("/api/runs/{run_id}/brief/export.pdf")
    def export_brief_pdf(run_id: UUID):
        with locks[run_id.int % len(locks)]:
            state, pause, unfinished = snapshot(run_id)
            if pause or unfinished or state.get("planning_status") != "ready":
                raise HTTPException(409, "Approve the search plan before exporting the brief.")
            market_brief = briefs.get(run_id)
            if not market_brief or not market_brief.get("brief"):
                raise HTTPException(409, "Generate the market brief before exporting PDF.")
            try:
                pdf_bytes = render_brief_pdf(market_brief["brief"])
            except ValidationError:
                raise HTTPException(422, "Stored market brief cannot be rendered as PDF.") from None
            return Response(
                content=pdf_bytes,
                media_type="application/pdf",
                headers={"Content-Disposition": 'attachment; filename="talent-scout-market-brief.pdf"'},
            )

    if WEB_DIST.is_dir():
        app.mount("/", StaticFiles(directory=WEB_DIST, html=True), name="workspace")
    else:
        @app.get("/", response_class=HTMLResponse)
        def workspace():
            return "<h1>Talent Market Scout</h1><p>Build the web app with npm run build in the web folder, or use the Vite dev server.</p>"

    return app


app = create_app()
