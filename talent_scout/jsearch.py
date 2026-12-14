import os
from typing import Literal

import httpx
from dotenv import load_dotenv
from pydantic import BaseModel, ValidationError


class Posting(BaseModel):
    id: str
    title: str
    employer: str | None = None
    location: str | None = None
    country: str | None = None
    description: str = ""
    posted_at: str | None = None
    apply_url: str | None = None
    is_remote: bool | None = None
    salary_text: str | None = None
    salary_min: float | None = None
    salary_max: float | None = None
    salary_period: str | None = None


class SearchPage(BaseModel):
    postings: list[Posting]
    cursor: str | None = None
    skipped_rows: int = 0


FailureReason = Literal["missing_key", "not_subscribed", "rate_limit", "timeout", "api_error", "invalid_response"]


class SearchFailure(RuntimeError):
    def __init__(self, reason: FailureReason, message: str):
        super().__init__(message)
        self.reason = reason


def fetch_page(
    *, title: str, geography: str, country: str, days: int,
    remote_only: bool, cursor: str | None,
) -> SearchPage:
    load_dotenv()
    key = os.getenv("JSEARCH_API_KEY")
    if not key:
        raise SearchFailure("missing_key", "Set JSEARCH_API_KEY in .env to search for jobs.")
    # JSearch has preset windows. The graph checks timestamps against the exact plan window.
    window = next((name for limit, name in ((1, "today"), (3, "3days"), (7, "week"), (30, "month"))
                   if days <= limit), "all")
    params = {"query": f"{title} in {geography}", "country": country, "date_posted": window, "num_pages": 1}
    if remote_only:
        params["work_from_home"] = "true"
    if cursor:
        params["cursor"] = cursor
    try:
        response = httpx.get(
            "https://api.openwebninja.com/jsearch/search-v2",
            params=params, headers={"x-api-key": key}, timeout=30,
        )
        response.raise_for_status()
    except httpx.TimeoutException:
        raise SearchFailure("timeout", "JSearch timed out. The search kept the postings already collected.") from None
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 429:
            raise SearchFailure("rate_limit", "JSearch reached its rate limit or quota.") from None
        if error.response.status_code == 403:
            try:
                detail = error.response.json().get("error", {}).get("message", "")
            except (ValueError, AttributeError):
                detail = ""
            if isinstance(detail, str) and "not subscribed" in detail.casefold():
                raise SearchFailure("not_subscribed", "The configured OpenWeb Ninja key needs an active JSearch subscription.") from None
        raise SearchFailure("api_error", f"JSearch returned HTTP {error.response.status_code}.") from None
    except httpx.RequestError:
        raise SearchFailure("api_error", "Could not connect to JSearch.") from None

    try:
        envelope = response.json()
        data = envelope["data"]
        rows = data["jobs"]
        cursor = data.get("cursor")
        if not isinstance(rows, list) or (cursor is not None and not isinstance(cursor, str)):
            raise ValueError
    except (ValueError, TypeError, AttributeError, KeyError):
        raise SearchFailure("invalid_response", "JSearch returned an unreadable result.") from None

    postings = []
    for row in rows:
        if not isinstance(row, dict) or not row.get("job_id") or not row.get("job_title"):
            continue
        try:
            postings.append(Posting(
                id=row["job_id"], title=row["job_title"], employer=row.get("employer_name"),
                location=row.get("job_location") or row.get("job_city"), country=row.get("job_country"),
                description=row.get("job_description") or "", posted_at=row.get("job_posted_at_datetime_utc"),
                apply_url=row.get("job_apply_link"), is_remote=row.get("job_is_remote"),
                salary_text=row.get("job_salary"), salary_min=row.get("job_min_salary"),
                salary_max=row.get("job_max_salary"), salary_period=row.get("job_salary_period"),
            ))
        except ValidationError:
            continue
    return SearchPage(postings=postings, cursor=cursor, skipped_rows=len(rows) - len(postings))
