"""Run the local planner with python -m memory_lab.web."""
from contextlib import asynccontextmanager
from typing import Annotated, Literal

import uvicorn
from fastapi import FastAPI, HTTPException, Request as HTTPRequest
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from memory_lab.forecast import Planner, ROOT, normalize


@asynccontextmanager
async def lifespan(app):
    app.state.planner = Planner()
    yield


class Review(BaseModel):
    days: float = Field(gt=0, le=36500, allow_inf_nan=False)
    recalled: bool


class Request(BaseModel):
    word: str = Field(min_length=1, max_length=100)
    history: list[Review] = Field(default_factory=list, max_length=300)
    method: Literal["threshold", "ssp"] = "threshold"
    goal: int = Field(default=80, ge=60, le=95)
    override: Annotated[int, Field(ge=1, le=10)] | None = None


def forecast(request: Request, http_request: HTTPRequest):
    """Estimate half-life and the next interval, in days since the last study."""
    if not normalize(request.word):
        raise HTTPException(422, "Enter a word or phrase.")
    return http_request.app.state.planner.forecast(
        request.word, [(entry.days, entry.recalled) for entry in request.history],
        request.goal, request.override, request.method)


def create_app():
    app = FastAPI(title="Memory Lab", lifespan=lifespan, redoc_url=None)
    app.post("/api/forecast")(forecast)
    app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")
    return app


app = create_app()


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8765)
