from flask import Flask, request, jsonify
from flask_cors import CORS
import random

# OR-Tools import with fallback
try:
    from ortools.sat.python import cp_model
    ORTOOLS_AVAILABLE = True
except ImportError:
    ORTOOLS_AVAILABLE = False
    print("WARNING: OR-Tools not available, using fallback algorithm")

app = Flask(__name__)
CORS(app)

@app.route('/health', methods=['GET'])
def health():
    return jsonify({"status": "healthy", "ortools": ORTOOLS_AVAILABLE})

@app.route('/generate', methods=['POST'])
def generate():
    try:
        data = request.get_json()
        
        # Validate required fields
        required_fields = ['teachers', 'subjects', 'departments']
        for field in required_fields:
            if field not in data:
                return jsonify({"error": f"Missing required field: {field}"}), 400
        
        # Extract parameters
        days = data.get('days', 5)
        slots_per_day = data.get('slots_per_day', 8)
        lunch_slot_idx = data.get('lunch_slot_idx', 4)
        timeout_seconds = data.get('timeout_seconds', 30)
        
        if ORTOOLS_AVAILABLE:
            return generate_with_ortools(data, days, slots_per_day, lunch_slot_idx, timeout_seconds)
        else:
            return generate_fallback(data, days, slots_per_day, lunch_slot_idx)
            
    except Exception as e:
        return jsonify({"error": str(e)}), 500

def generate_with_ortools(data, days, slots_per_day, lunch_slot_idx, timeout_seconds):
    """Enhanced OR-Tools solver with all hard constraints"""
    
    teachers_list = data['teachers']
    subjects_list = data['subjects']
    departments_list = data['departments']
    
    # Build sections list
    sections_list = []
    for dept in departments_list:
        sections_list.extend(dept['sections'])
    
    # Pre-validation
    if len(teachers_list) == 0:
        return jsonify({"error": "No teachers found. Please add teachers first."}), 400
    if len(subjects_list) == 0:
        return jsonify({"error": "No subjects found. Please add subjects first."}), 400
    if len(sections_list) == 0:
        return jsonify({"error": "No sections found. Please add departments with sections."}), 400
    
    # Build occurrences (section, subject, hours_needed)
    occurrences = []
    total_required_hours = 0
    
    for subject in subjects_list:
        for dept_name in subject.get('departments', []):
            dept = next((d for d in departments_list if d['name'] == dept_name), None)
            if dept:
                for section in dept['sections']:
                    hours_needed = subject.get('hoursPerWeek', 3)
                    
                    if subject.get('type') == 'lab':
                        # Lab: one occurrence of 3 consecutive slots
                        occurrences.append({
                            'subject_id': subject['id'],
                            'subject_code': subject['code'],
                            'section': section,
                            'is_lab': True,
                            'consecutive_slots': 3,
                            'possible_teachers': subject.get('teachers', []),
                            'hours_needed': 3
                        })
                        total_required_hours += 3
                    else:
                        # Theory: multiple single-slot occurrences
                        for h in range(hours_needed):
                            occurrences.append({
                                'subject_id': subject['id'],
                                'subject_code': subject['code'],
                                'section': section,
                                'is_lab': False,
                                'consecutive_slots': 1,
                                'possible_teachers': subject.get('teachers', []),
                                'hours_needed': 1
                            })
                            total_required_hours += 1
    
    # Feasibility check
    available_slots = days * (slots_per_day - 1) * len(sections_list)  # -1 for lunch
    if total_required_hours > available_slots:
        return jsonify({
            "error": f"Not enough slots. Required: {total_required_hours}, Available: {available_slots}. Reduce subject hours or add more time slots."
        }), 400
    
    # Teacher workload check
    teacher_ids = [t['id'] for t in teachers_list]
    for teacher_id in teacher_ids:
        teacher_occurrences = [occ for occ in occurrences if teacher_id in occ['possible_teachers']]
        teacher_load = sum(occ['hours_needed'] for occ in teacher_occurrences)
        max_reasonable_load = days * (slots_per_day - 1)
        
        if teacher_load > max_reasonable_load * 1.2:  # Allow 20% overload
            teacher_name = next((t['name'] for t in teachers_list if t['id'] == teacher_id), 'Unknown')
            return jsonify({
                "error": f"Teacher {teacher_name} overloaded ({teacher_load} hours). Assign additional teachers or reduce hours."
            }), 400
    
    # OR-Tools Model
    model = cp_model.CpModel()
    
    O = len(occurrences)
    total_slots = days * slots_per_day
    
    # Variables: assign[occ_idx, slot] = 1 if occurrence assigned to slot
    assign = {}
    for oi in range(O):
        for si in range(total_slots):
            assign[(oi, si)] = model.NewBoolVar(f"assign_o{oi}_s{si}")
    
    # Teacher assignment variables
    teacher_assign = {}
    for oi, occ in enumerate(occurrences):
        for teacher_id in occ['possible_teachers']:
            teacher_assign[(oi, teacher_id)] = model.NewBoolVar(f"teacher_o{oi}_t{teacher_id}")
    
    # CONSTRAINT 1: Each occurrence assigned to exactly one slot (or consecutive slots for labs)
    for oi, occ in enumerate(occurrences):
        if occ['is_lab']:
            # Lab must occupy exactly 3 consecutive slots
            lab_starts = []
            
            for d in range(days):
                for t in range(slots_per_day - 2):  # -2 to fit 3 slots
                    start_slot = d * slots_per_day + t
                    
                    # Skip if would overlap lunch
                    if any((start_slot + k) % slots_per_day == lunch_slot_idx for k in range(3)):
                        continue
                    
                    # Create start variable
                    start_var = model.NewBoolVar(f"lab_start_o{oi}_s{start_slot}")
                    lab_starts.append(start_var)
                    
                    # If lab starts here, occupy 3 consecutive slots
                    for k in range(3):
                        model.Add(assign[(oi, start_slot + k)] == 1).OnlyEnforceIf(start_var)
                        model.Add(assign[(oi, start_slot + k)] == 0).OnlyEnforceIf(start_var.Not())
            
            # Exactly one start position
            if lab_starts:
                model.Add(sum(lab_starts) == 1)
            else:
                return jsonify({"error": f"Cannot fit lab {occ['subject_code']} - no valid 3-slot blocks available"}), 400
        else:
            # Theory: exactly one slot
            model.Add(sum(assign[(oi, si)] for si in range(total_slots)) == 1)
    
    # CONSTRAINT 2: Each occurrence has exactly one teacher
    for oi, occ in enumerate(occurrences):
        if occ['possible_teachers']:
            model.Add(sum(teacher_assign[(oi, t)] for t in occ['possible_teachers']) == 1)
    
    # CONSTRAINT 3: No teacher double booking
    for teacher_id in teacher_ids:
        for si in range(total_slots):
            teacher_busy_vars = []
            for oi, occ in enumerate(occurrences):
                if teacher_id in occ['possible_teachers']:
                    busy_var = model.NewBoolVar(f"busy_o{oi}_s{si}_t{teacher_id}")
                    model.AddBoolAnd([assign[(oi, si)], teacher_assign[(oi, teacher_id)]]).OnlyEnforceIf(busy_var)
                    teacher_busy_vars.append(busy_var)
            
            if teacher_busy_vars:
                model.Add(sum(teacher_busy_vars) <= 1)
    
    # CONSTRAINT 4: No section clash
    for section in sections_list:
        for si in range(total_slots):
            section_occurrences = [oi for oi, occ in enumerate(occurrences) if occ['section'] == section]
            if section_occurrences:
                model.Add(sum(assign[(oi, si)] for oi in section_occurrences) <= 1)
    
    # CONSTRAINT 5: Fixed lunch slot - no classes
    for oi in range(O):
        for d in range(days):
            lunch_slot = d * slots_per_day + lunch_slot_idx
            if lunch_slot < total_slots:
                model.Add(assign[(oi, lunch_slot)] == 0)
    
    # CONSTRAINT 6: Teacher workload balancing (soft)
    teacher_loads = {}
    for teacher_id in teacher_ids:
        teacher_loads[teacher_id] = model.NewIntVar(0, total_slots, f"load_{teacher_id}")
        
        load_vars = []
        for oi, occ in enumerate(occurrences):
            if teacher_id in occ['possible_teachers']:
                for si in range(total_slots):
                    load_var = model.NewBoolVar(f"load_o{oi}_s{si}_t{teacher_id}")
                    model.AddBoolAnd([assign[(oi, si)], teacher_assign[(oi, teacher_id)]]).OnlyEnforceIf(load_var)
                    load_vars.append(load_var)
        
        model.Add(teacher_loads[teacher_id] == sum(load_vars))
    
    # Balance loads (difference <= 2)
    if len(teacher_ids) > 1:
        for i in range(len(teacher_ids)):
            for j in range(i + 1, len(teacher_ids)):
                t1, t2 = teacher_ids[i], teacher_ids[j]
                model.Add(teacher_loads[t1] - teacher_loads[t2] <= 2)
                model.Add(teacher_loads[t2] - teacher_loads[t1] <= 2)
    
    # Solve
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = timeout_seconds
    solver.parameters.random_seed = random.randint(1, 1000000)
    solver.parameters.num_search_workers = 4
    
    status = solver.Solve(model)
    
    if status not in [cp_model.OPTIMAL, cp_model.FEASIBLE]:
        if status == cp_model.INFEASIBLE:
            return jsonify({"error": "No feasible solution. Check constraints: reduce hours, add teachers, or increase slots."}), 400
        else:
            return jsonify({"error": "Solver timeout. Try reducing complexity or increasing timeout."}), 400
    
    # Build output
    return build_timetable_output(
        occurrences, assign, teacher_assign, solver, 
        teachers_list, days, slots_per_day, lunch_slot_idx, sections_list
    )

def build_timetable_output(occurrences, assign, teacher_assign, solver, teachers_list, days, slots_per_day, lunch_slot_idx, sections_list):
    """Build the timetable output from solver results"""
    
    days_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][:days]
    slots_list = [
        {"slot_idx": i, "label": f"Slot {i+1}", "start": f"{10+i}:00", "end": f"{10+i}:50"}
        for i in range(slots_per_day)
    ]
    slots_list[lunch_slot_idx]["label"] = f"{slots_list[lunch_slot_idx]['start']}–{slots_list[lunch_slot_idx]['end']} (Lunch)"
    
    # Initialize timetables
    sections = {}
    teachers = {}
    
    teacher_name_map = {t['id']: t['name'] for t in teachers_list}
    
    # Initialize section timetables
    for section in sections_list:
        sections[section] = {}
        for day in days_names:
            sections[section][day] = [None] * slots_per_day
            # Set lunch
            sections[section][day][lunch_slot_idx] = {
                "subject_code": "LUNCH",
                "teacher_name": "LUNCH BREAK",
                "is_lunch": True
            }
    
    # Initialize teacher timetables
    for teacher in teachers_list:
        teachers[teacher['name']] = {}
        for day in days_names:
            teachers[teacher['name']][day] = [None] * slots_per_day
            # Set lunch
            teachers[teacher['name']][day][lunch_slot_idx] = {
                "subject_code": "LUNCH",
                "section": "LUNCH BREAK",
                "is_lunch": True
            }
    
    # Fill assigned slots
    for oi, occ in enumerate(occurrences):
        for si in range(days * slots_per_day):
            if solver.Value(assign[(oi, si)]) == 1:
                day_idx = si // slots_per_day
                slot_idx = si % slots_per_day
                
                if day_idx < len(days_names) and slot_idx != lunch_slot_idx:
                    # Find assigned teacher
                    assigned_teacher_id = None
                    for teacher_id in occ['possible_teachers']:
                        if (oi, teacher_id) in teacher_assign and solver.Value(teacher_assign[(oi, teacher_id)]) == 1:
                            assigned_teacher_id = teacher_id
                            break
                    
                    if assigned_teacher_id:
                        teacher_name = teacher_name_map.get(assigned_teacher_id, "Unknown")
                        
                        # Section timetable
                        sections[occ['section']][days_names[day_idx]][slot_idx] = {
                            "subject_id": occ['subject_id'],
                            "subject_code": occ['subject_code'],
                            "teacher_id": assigned_teacher_id,
                            "teacher_name": teacher_name,
                            "is_lab": occ['is_lab']
                        }
                        
                        # Teacher timetable
                        teachers[teacher_name][days_names[day_idx]][slot_idx] = {
                            "subject_code": occ['subject_code'],
                            "section": occ['section'],
                            "is_lab": occ['is_lab']
                        }
    
    return jsonify({
        "status": "OK",
        "days": days_names,
        "slots": slots_list,
        "sections": sections,
        "teachers": teachers,
        "diagnostics": {
            "solver_time": solver.WallTime(),
            "total_occurrences": len(occurrences),
            "solver_status": "OR-TOOLS_ENHANCED",
            "warnings": []
        }
    })

def generate_fallback(data, days, slots_per_day, lunch_slot_idx):
    """Simple fallback algorithm"""
    
    teachers_list = data['teachers']
    subjects_list = data['subjects']
    departments_list = data['departments']
    
    days_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][:days]
    slots_list = [
        {"slot_idx": i, "label": f"Slot {i+1}", "start": f"{10+i}:00", "end": f"{10+i}:50"}
        for i in range(slots_per_day)
    ]
    
    # Build sections
    sections_list = []
    for dept in departments_list:
        sections_list.extend(dept['sections'])
    
    # Initialize timetables
    sections = {}
    teachers = {}
    
    teacher_name_map = {t['id']: t['name'] for t in teachers_list}
    
    for section in sections_list:
        sections[section] = {}
        for day in days_names:
            sections[section][day] = [None] * slots_per_day
            sections[section][day][lunch_slot_idx] = {
                "subject_code": "LUNCH",
                "teacher_name": "LUNCH BREAK",
                "is_lunch": True
            }
    
    for teacher in teachers_list:
        teachers[teacher['name']] = {}
        for day in days_names:
            teachers[teacher['name']][day] = [None] * slots_per_day
            teachers[teacher['name']][day][lunch_slot_idx] = {
                "subject_code": "LUNCH",
                "section": "LUNCH BREAK",
                "is_lunch": True
            }
    
    # Simple assignment
    for subject in subjects_list:
        for dept_name in subject.get('departments', []):
            dept = next((d for d in departments_list if d['name'] == dept_name), None)
            if dept:
                for section in dept['sections']:
                    hours_needed = subject.get('hoursPerWeek', 3)
                    
                    if subject.get('type') == 'lab':
                        # Try to assign lab (3 consecutive slots)
                        assigned = False
                        for attempt in range(50):
                            day_idx = random.randint(0, days - 1)
                            start_slot = random.randint(0, slots_per_day - 3)
                            
                            if start_slot == lunch_slot_idx or start_slot + 1 == lunch_slot_idx or start_slot + 2 == lunch_slot_idx:
                                continue
                            
                            # Check if slots are free
                            slots_free = all(
                                sections[section][days_names[day_idx]][start_slot + k] is None
                                for k in range(3)
                            )
                            
                            if slots_free and subject.get('teachers'):
                                teacher_id = random.choice(subject['teachers'])
                                teacher_name = teacher_name_map.get(teacher_id, "Unknown")
                                
                                # Check teacher availability
                                teacher_free = all(
                                    teachers[teacher_name][days_names[day_idx]][start_slot + k] is None
                                    for k in range(3)
                                )
                                
                                if teacher_free:
                                    # Assign lab
                                    for k in range(3):
                                        slot_idx = start_slot + k
                                        sections[section][days_names[day_idx]][slot_idx] = {
                                            "subject_id": subject['id'],
                                            "subject_code": subject['code'],
                                            "teacher_id": teacher_id,
                                            "teacher_name": teacher_name,
                                            "is_lab": True
                                        }
                                        
                                        teachers[teacher_name][days_names[day_idx]][slot_idx] = {
                                            "subject_code": subject['code'],
                                            "section": section,
                                            "is_lab": True
                                        }
                                    
                                    assigned = True
                                    break
                    else:
                        # Theory subjects
                        assigned_hours = 0
                        for attempt in range(100):
                            if assigned_hours >= hours_needed:
                                break
                                
                            day_idx = random.randint(0, days - 1)
                            slot_idx = random.randint(0, slots_per_day - 1)
                            
                            if slot_idx == lunch_slot_idx:
                                continue
                            
                            if sections[section][days_names[day_idx]][slot_idx] is None and subject.get('teachers'):
                                teacher_id = random.choice(subject['teachers'])
                                teacher_name = teacher_name_map.get(teacher_id, "Unknown")
                                
                                if teachers[teacher_name][days_names[day_idx]][slot_idx] is None:
                                    # Assign
                                    sections[section][days_names[day_idx]][slot_idx] = {
                                        "subject_id": subject['id'],
                                        "subject_code": subject['code'],
                                        "teacher_id": teacher_id,
                                        "teacher_name": teacher_name,
                                        "is_lab": False
                                    }
                                    
                                    teachers[teacher_name][days_names[day_idx]][slot_idx] = {
                                        "subject_code": subject['code'],
                                        "section": section,
                                        "is_lab": False
                                    }
                                    
                                    assigned_hours += 1
    
    return jsonify({
        "status": "OK",
        "days": days_names,
        "slots": slots_list,
        "sections": sections,
        "teachers": teachers,
        "diagnostics": {
            "solver_time": 0.1,
            "solver_status": "FALLBACK_SIMPLE",
            "warnings": ["Using fallback algorithm - install OR-Tools for optimal results"]
        }
    })

if __name__ == '__main__':
    print("Enhanced Timetable Solver Starting...")
    if ORTOOLS_AVAILABLE:
        print("✅ OR-Tools CP-SAT solver loaded")
    else:
        print("⚠️ Using fallback algorithm")
    print("Server: http://localhost:8000")
    app.run(host='0.0.0.0', port=8000, debug=True)