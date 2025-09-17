from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import List, Dict, Optional
from solver import generate_timetable
import uvicorn

app = FastAPI(title="Timetable Solver API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    
)

class Slot(BaseModel):
    slot_idx: int
    label: str

class Teacher(BaseModel):
    id: str
    name: str
    unavailable: Optional[List[Dict[str, int]]] = []

class Classroom(BaseModel):
    id: str
    name: str
    capacity: int
    type: str = "classroom"

class Batch(BaseModel):
    id: str
    name: str
    strength: int = 0

class Subject(BaseModel):
    id: str
    code: str
    name: str
    teacherId: str
    batchIds: List[str]
    hoursPerWeek: int = Field(..., ge=1, le=20)
    is_lab: bool = False
    roomId: Optional[str] = None

class GenerateRequest(BaseModel):
    days: int = Field(..., ge=1, le=7)
    slots_per_day: int = Field(..., ge=1, le=12)
    slots: List[Slot]
    lunch_slot: int = 4
    teachers: List[Teacher]
    classrooms: List[Classroom]
    batches: List[Batch]
    subjects: List[Subject]
    timeout_seconds: int = 30
    no_free_periods: bool = False

@app.get("/health")
def health():
    return {"status": "healthy"}

@app.post("/generate")
def generate(req: GenerateRequest):
    try:
        result = generate_timetable(req.dict(), req.timeout_seconds, req.no_free_periods)
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)