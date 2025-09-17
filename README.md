# Smart Timetable Solver - SIH 2024 🔥

**Multi-Department College Timetable System** with OR-Tools CP-SAT solver for constraint-based scheduling.

## 🚀 SIH Features (NEW!)

### Multi-Department Support
- **Multiple Branches**: CSE, AIML, IT, etc.
- **Common Subjects**: Same syllabus across departments (DBMS, OS)
- **Branch-Specific**: Unique subjects per department (ML, AI, Networks)
- **Shared Teachers**: Same faculty teaching multiple departments
- **Dual Output**: Student timetables + Teacher schedules

### Smart Constraints
- ✅ No teacher double-booking across all departments
- ✅ No section conflicts within departments  
- ✅ Lab blocks (3 consecutive periods)
- ✅ Fixed lunch breaks
- ✅ Optimal resource utilization

## Quick Start

1. **Install Dependencies**:
```bash
cd backend
pip install -r requirements_simple.txt
```

2. **Start Backend**:
```bash
python simple_app.py
```

3. **Open Frontend**:
Open `index.html` in browser. Backend runs at `http://localhost:8000`.

4. **Test Multi-Department**:
```bash
python demo_multi_dept.py
```

## 🎯 SIH Demo Flow

1. **Switch to Multi-Department Mode** in Generate tab
2. **Add Departments**: CSE, AIML, IT
3. **Configure Sections**: CSE-A, CSE-B, AIML-A, IT-A
4. **Add Subjects**: 
   - Common: DBMS (Prof. Sharma), OS (Prof. Kumar)
   - Branch-specific: ML (CSE), AI (AIML), Networks (IT)
5. **Generate**: OR-Tools creates conflict-free schedule
6. **View Results**: 
   - Section-wise timetables for students
   - Teacher-wise schedules automatically generated

## API Endpoints

### Single Department (Legacy)
```json
POST /generate
{
  "days": 5,
  "slots_per_day": 8,
  "subjects": [...]
}
```

### Multi-Department (SIH)
```json
POST /generate
{
  "departments": [
    {
      "name": "CSE",
      "sections": ["CSE-A", "CSE-B"],
      "subjects": [
        {"code": "DBMS", "teacher": "Prof. Sharma", "common": true},
        {"code": "ML", "teacher": "Prof. Gupta", "common": false}
      ]
    }
  ]
}
```

## File Structure
```
backend/
├── simple_app.py           # Multi-dept Flask server + OR-Tools
├── requirements_simple.txt # Dependencies (Flask + OR-Tools)
└── app.py                  # Original FastAPI version

index.html                  # Frontend with multi-dept UI
script.js                  # Enhanced JS with dual views
style.css                  # Responsive styling
demo_multi_dept.py         # SIH demo script
```

## Usage

### Single Department Mode
1. Add departments, teachers, classrooms, batches, subjects
2. Select department and batches
3. Generate timetable

### Multi-Department Mode (SIH)
1. Switch to "Multi-Department Mode"
2. Add departments with sections and subjects
3. Mark common subjects (shared across departments)
4. Generate → Get both student and teacher timetables
5. Toggle between Section View and Teacher View

## 🏆 SIH Presentation Points

1. **Real College Problem**: Multiple departments, shared resources
2. **Smart Constraints**: OR-Tools ensures no conflicts
3. **Dual Output**: Student + Teacher timetables from single generation
4. **Scalable**: Handles any number of departments/sections
5. **Industry Ready**: Production-grade constraint solver

## Tech Stack
- **Backend**: Flask + Google OR-Tools CP-SAT
- **Frontend**: Vanilla JS + Responsive CSS
- **Solver**: Constraint Programming (CP-SAT)
- **Architecture**: RESTful API + SPA

## Docker (Optional)
```bash
cd backend
docker build -t timetable-backend .
docker run -p 8000:8000 timetable-backend
```