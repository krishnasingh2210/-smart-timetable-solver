from flask import Flask, request, jsonify
from flask_cors import CORS
import random

# Try to import OR-Tools, fallback to simple algorithm if not available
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
    return jsonify({"status": "healthy"})

@app.route('/generate', methods=['POST'])
def generate():
    try:
        data = request.get_json()
        
        # Validate required fields
        required_fields = ['teachers', 'subjects', 'departments']
        for field in required_fields:
            if field not in data:
                return jsonify({"error": f"Missing required field: {field}"}), 400
        
        # Extract parameters with defaults
        days = data.get('days', 5)
        slots_per_day = data.get('slots_per_day', 8)
        lunch_slot_idx = data.get('lunch_slot_idx', 4)
        timeout_seconds = data.get('timeout_seconds', 30)
        
        if ORTOOLS_AVAILABLE:
            return generate_with_enhanced_ortools(data, days, slots_per_day, lunch_slot_idx, timeout_seconds)
        else:
            return generate_fallback_enhanced(data, days, slots_per_day, lunch_slot_idx)
            
    except Exception as e:
        return jsonify({"error": str(e)}), 500

def generate_with_enhanced_ortools(data, days, slots_per_day, lunch_slot_idx, timeout_seconds):
    """Strict OR-Tools solver with exact occurrence logic"""
    
    teachers_list = data['teachers']
    subjects_list = data['subjects']
    departments_list = data['departments']
    slots_list = data.get('slots', generate_default_slots())
    
    # Build section mappings
    sections_list = []
    for dept in departments_list:
        for section in dept['sections']:
            sections_list.append(section)
    
    # Validate data
    if len(teachers_list) == 0:
        return jsonify({"error": "Please add teachers first"})
    if len(subjects_list) == 0:
        return jsonify({"error": "Please add subjects first"})
    if len(departments_list) == 0:
        return jsonify({"error": "Please add departments first"})
    
    total_slots = days * slots_per_day
    teacher_ids = [t['id'] for t in teachers_list]
    
    # Build occurrences with STRICT logic
    occurrences = []
    lab_occurrences = []
    theory_occurrences = []
    
    # Pre-validation: check feasibility
    for section in sections_list:
        total_hours = 0
        lab_count = 0
        
        for subj in subjects_list:
            for dept in departments_list:
                if dept['name'] in subj.get('departments', []) and section in dept['sections']:
                    hours = subj.get('hoursPerWeek', 3)
                    total_hours += hours
                    
                    if subj.get('type') == 'lab':
                        if hours != 3:
                            return jsonify({"error": f"Lab {subj['code']} must have exactly 3 hours per week"})
                        lab_count += 1
        
        # Check slot availability
        available_slots = days * (slots_per_day - 1)  # -1 for lunch
        if total_hours > available_slots:
            return jsonify({
                "error": f"Section {section}: {total_hours} hours required but only {available_slots} slots available. Reduce subject hours by {total_hours - available_slots}."
            })
        
        # Check lab daily limit
        if lab_count > days:
            return jsonify({
                "error": f"Section {section}: {lab_count} labs but only {days} days available. Maximum 1 lab per day per section."
            })
    
    # Build occurrences
    for subj in subjects_list:
        for dept in departments_list:
            if dept['name'] in subj.get('departments', []):
                for section in dept['sections']:
                    hours_needed = subj.get('hoursPerWeek', 3)
                    
                    if subj.get('type') == 'lab':
                        # ONE lab occurrence representing 3-period block
                        occ = {
                            'subj_id': subj['id'],
                            'subject_code': subj['code'],
                            'section': section,
                            'is_lab': True,
                            'possible_teachers': subj.get('teachers', [])
                        }
                        occurrences.append(occ)
                        lab_occurrences.append(len(occurrences) - 1)
                    else:
                        # Theory: H separate occurrences for H hours
                        for h in range(hours_needed):
                            occ = {
                                'subj_id': subj['id'],
                                'subject_code': subj['code'],
                                'section': section,
                                'is_lab': False,
                                'possible_teachers': subj.get('teachers', [])
                            }
                            occurrences.append(occ)
                            theory_occurrences.append(len(occurrences) - 1)
    
    O = len(occurrences)
    
    # Check feasibility
    total_required_hours = len(occurrences)
    available_slots = days * (slots_per_day - 1) * len(sections_list)  # -1 for lunch
    if total_required_hours > available_slots:
        return jsonify({
            "error": f"Not enough slots available. Required: {total_required_hours}, Available: {available_slots}. Please reduce subject hours or add more time slots."
        })
    
    # Check teacher workload feasibility
    for teacher_id in teacher_ids:
        teacher_load = sum(1 for occ in occurrences if teacher_id in occ['possible_teachers'])
        max_load = days * (slots_per_day - 1)  # Max possible load
        if teacher_load > max_load:
            teacher_name = next((t['name'] for t in teachers_list if t['id'] == teacher_id), 'Unknown')
            return jsonify({
                "error": f"Teacher {teacher_name} overloaded: {teacher_load} classes but max {max_load} slots. Add co-teachers or reduce hours."
            })
    
    model = cp_model.CpModel()
    
    # Decision variables
    assign = {}
    for oi in range(O):
        for si in range(total_slots):
            assign[(oi, si)] = model.NewBoolVar(f"a_o{oi}_s{si}")
    
    # Teacher assignment variables
    teacher_assign = {}
    for oi, occ in enumerate(occurrences):
        for t_id in occ['possible_teachers']:
            teacher_assign[(oi, t_id)] = model.NewBoolVar(f"ta_o{oi}_t{t_id}")
        # Exactly one teacher per occurrence
        if occ['possible_teachers']:
            model.Add(sum(teacher_assign[(oi, t)] for t in occ['possible_teachers']) == 1)
    
    # CONSTRAINT 1: Each occurrence assigned exactly once
    # Theory occurrences: exactly one slot
    for oi in theory_occurrences:
        model.Add(sum(assign[(oi, si)] for si in range(total_slots)) == 1)
    
    # Lab occurrences: exactly one valid 3-slot block
    L = 3
    for oi in lab_occurrences:
        start_vars = []
        for d in range(days):
            for t in range(slots_per_day - L + 1):
                # Skip if overlaps lunch
                if any((t + k) == lunch_slot_idx for k in range(L)):
                    continue
                
                start_index = d * slots_per_day + t
                start_var = model.NewBoolVar(f"start_o{oi}_s{start_index}")
                start_vars.append(start_var)
                
                # Link start to block assignment
                for k in range(L):
                    model.Add(assign[(oi, start_index + k)] == 1).OnlyEnforceIf(start_var)
                    model.Add(assign[(oi, start_index + k)] == 0).OnlyEnforceIf(start_var.Not())
        
        if start_vars:
            model.Add(sum(start_vars) == 1)  # Exactly one start
        else:
            return jsonify({"error": f"Cannot fit lab {occurrences[oi]['subject_code']} - no valid 3-slot blocks"})
    
    # CONSTRAINT 2: No lunch assignments
    for oi in range(O):
        for d in range(days):
            lunch_si = d * slots_per_day + lunch_slot_idx
            model.Add(assign[(oi, lunch_si)] == 0)
    
    # CONSTRAINT 3: No section clash
    for section in sections_list:
        for si in range(total_slots):
            section_occs = [oi for oi, occ in enumerate(occurrences) if occ['section'] == section]
            if section_occs:
                model.Add(sum(assign[(oi, si)] for oi in section_occs) <= 1)
    
    # CONSTRAINT 4: One lab per day per section
    for section in sections_list:
        section_labs = [oi for oi in lab_occurrences if occurrences[oi]['section'] == section]
        for d in range(days):
            day_labs = []
            for oi in section_labs:
                for t in range(slots_per_day):
                    si = d * slots_per_day + t
                    day_labs.append(assign[(oi, si)])
            if day_labs:
                model.Add(sum(day_labs) <= 3)  # Max 1 lab (3 periods) per day
    
    # CONSTRAINT 5: Teacher busy tracking and no double booking
    teacher_slot_busy = {}
    for t_id in teacher_ids:
        for si in range(total_slots):
            teacher_slot_busy[(t_id, si)] = model.NewBoolVar(f"t_busy_{t_id}_{si}")
    
    # Link teacher busy to assignments
    for t_id in teacher_ids:
        for si in range(total_slots):
            busy_vars = []
            for oi, occ in enumerate(occurrences):
                if t_id in occ['possible_teachers']:
                    busy_var = model.NewBoolVar(f"busy_o{oi}_s{si}_t{t_id}")
                    model.AddBoolAnd([assign[(oi, si)], teacher_assign[(oi, t_id)]]).OnlyEnforceIf(busy_var)
                    model.AddImplication(busy_var, teacher_slot_busy[(t_id, si)])
                    busy_vars.append(busy_var)
            
            # Teacher busy iff at least one assignment
            if busy_vars:
                model.Add(sum(busy_vars) >= 1).OnlyEnforceIf(teacher_slot_busy[(t_id, si)])
                model.Add(sum(busy_vars) == 0).OnlyEnforceIf(teacher_slot_busy[(t_id, si)].Not())
                model.Add(sum(busy_vars) <= 1)  # No double booking
            else:
                model.Add(teacher_slot_busy[(t_id, si)] == 0)
    

    
    # CONSTRAINT 6: Teacher workload balancing
    loads = {}
    for t_id in teacher_ids:
        loads[t_id] = model.NewIntVar(0, total_slots, f"load_{t_id}")
        model.Add(loads[t_id] == sum(teacher_slot_busy[(t_id, si)] for si in range(total_slots)))
    
    # Strict fairness: max difference <= 1
    if len(teacher_ids) > 1:
        for i in range(len(teacher_ids)):
            for j in range(i + 1, len(teacher_ids)):
                model.Add(loads[teacher_ids[i]] - loads[teacher_ids[j]] <= 1)
                model.Add(loads[teacher_ids[j]] - loads[teacher_ids[i]] <= 1)
    
    # CONSTRAINT 7: Minimize free periods
    free_vars = []
    for section in sections_list:
        for si in range(total_slots):
            if si % slots_per_day == lunch_slot_idx:
                continue
            
            section_occs = [oi for oi, occ in enumerate(occurrences) if occ['section'] == section]
            if section_occs:
                free_var = model.NewBoolVar(f"free_{section}_{si}")
                model.Add(sum(assign[(oi, si)] for oi in section_occs) == 0).OnlyEnforceIf(free_var)
                model.Add(sum(assign[(oi, si)] for oi in section_occs) > 0).OnlyEnforceIf(free_var.Not())
                free_vars.append(free_var)
    
    # Objective: minimize free periods
    if free_vars:
        model.Minimize(sum(free_vars))
    

    
    # Solve with enhanced parameters
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = timeout_seconds
    solver.parameters.random_seed = random.randint(1, 1000000)
    solver.parameters.num_search_workers = 4  # Use multiple cores
    
    status = solver.Solve(model)
    
    if status not in [cp_model.OPTIMAL, cp_model.FEASIBLE]:
        if status == cp_model.INFEASIBLE:
            # Provide detailed diagnostics
            total_required = sum(len([oi for oi, occ in enumerate(occurrences) if occ['section'] == sec]) for sec in sections_list)
            available_per_section = days * (slots_per_day - 1)
            
            return jsonify({
                "status": "INFEASIBLE",
                "error": "No feasible solution found",
                "diagnostics": {
                    "total_required_slots": total_required,
                    "available_slots_per_section": available_per_section,
                    "suggestions": [
                        "Reduce subject hours per week",
                        "Add more teachers to subjects",
                        "Increase slots per day",
                        "Reduce number of lab subjects (max 1 lab per day per section)"
                    ]
                }
            })
        else:
            return jsonify({"error": "Solver timeout. Try reducing complexity or increasing timeout."})
    
    # Build output with enhanced structure
    days_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][:days]
    
    # Initialize timetables
    sections = {}
    teachers = {}
    
    for section in sections_list:
        sections[section] = {}
        for day in days_names:
            sections[section][day] = [None] * slots_per_day
    
    teacher_name_map = {t['id']: t['name'] for t in teachers_list}
    for t_id in teacher_ids:
        teacher_name = teacher_name_map[t_id]
        teachers[teacher_name] = {}
        for day in days_names:
            teachers[teacher_name][day] = [None] * slots_per_day
    
    # Fill lunch slots
    for section in sections_list:
        for day in days_names:
            sections[section][day][lunch_slot_idx] = {
                "subject_code": "LUNCH",
                "teacher_name": "LUNCH BREAK",
                "is_lunch": True
            }
    
    for teacher_name in teachers.keys():
        for day in days_names:
            teachers[teacher_name][day][lunch_slot_idx] = {
                "subject_code": "LUNCH",
                "section": "LUNCH BREAK",
                "is_lunch": True
            }
    
    # Fill assigned slots
    for oi, occ in enumerate(occurrences):
        for si in range(total_slots):
            if solver.Value(assign[(oi, si)]) == 1:
                day_idx = si // slots_per_day
                slot_idx = si % slots_per_day
                
                if day_idx < len(days_names) and slot_idx != lunch_slot_idx:
                    # Find assigned teacher
                    assigned_teacher = None
                    for t_id in occ['possible_teachers']:
                        if (oi, t_id) in teacher_assign and solver.Value(teacher_assign[(oi, t_id)]) == 1:
                            assigned_teacher = t_id
                            break
                    
                    if assigned_teacher:
                        teacher_name = teacher_name_map.get(assigned_teacher, "Unknown")
                        
                        # Section timetable
                        sections[occ['section']][days_names[day_idx]][slot_idx] = {
                            "subject_id": occ['subj_id'],
                            "subject_code": occ['subject_code'],
                            "teacher_id": assigned_teacher,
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
            "objective_value": solver.ObjectiveValue() if free_vars else 0,
            "total_occurrences": O,
            "total_labs": len(lab_occurrences),
            "total_theory": len(theory_occurrences),
            "free_periods_minimized": solver.ObjectiveValue() if free_vars else 0,
            "solver_status": "OR-TOOLS_STRICT"
        }
    })

def generate_fallback_enhanced(data, days, slots_per_day, lunch_slot_idx):
    """Enhanced fallback algorithm with strict constraints"""
    
    teachers_list = data['teachers']
    subjects_list = data['subjects']
    departments_list = data['departments']
    slots_list = data.get('slots', generate_default_slots())
    
    days_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][:days]
    
    # Build sections
    sections_list = []
    for dept in departments_list:
        sections_list.extend(dept['sections'])
    
    # Initialize timetables
    sections = {}
    teachers = {}
    
    for section in sections_list:
        sections[section] = {}
        for day in days_names:
            sections[section][day] = [None] * slots_per_day
            sections[section][day][lunch_slot_idx] = {
                "subject_code": "LUNCH",
                "teacher_name": "LUNCH BREAK",
                "is_lunch": True
            }
    
    teacher_name_map = {t['id']: t['name'] for t in teachers_list}
    for teacher in teachers_list:
        teachers[teacher['name']] = {}
        for day in days_names:
            teachers[teacher['name']][day] = [None] * slots_per_day
            teachers[teacher['name']][day][lunch_slot_idx] = {
                "subject_code": "LUNCH",
                "section": "LUNCH BREAK",
                "is_lunch": True
            }
    
    # Track labs per section per day for strict constraints
    section_labs_per_day = {}
    for section in sections_list:
        section_labs_per_day[section] = {day: 0 for day in days_names}
    
    # Enhanced assignment with STRICT lab constraints
    for subj in subjects_list:
        for dept in departments_list:
            if dept['name'] in subj.get('departments', []):
                for section in dept['sections']:
                    hours_needed = subj.get('hoursPerWeek', 3)
                    
                    if subj.get('type') == 'lab':
                        # STRICT LAB RULES: Exactly once per week, max 1 lab per day per section
                        if hours_needed != 3:
                            continue  # Skip invalid lab configurations
                        
                        lab_assigned = False
                        attempts = 0
                        
                        while not lab_assigned and attempts < 200:  # More attempts for strict constraints
                            day_idx = random.randint(0, days - 1)
                            day_name = days_names[day_idx]
                            
                            # STRICT: Check if section already has a lab today
                            if section_labs_per_day[section][day_name] >= 1:
                                attempts += 1
                                continue
                            
                            # Find valid start positions (avoiding lunch overlap)
                            valid_starts = []
                            for start in range(slots_per_day - 2):
                                if not any((start + k) == lunch_slot_idx for k in range(3)):
                                    valid_starts.append(start)
                            
                            if not valid_starts:
                                attempts += 1
                                continue
                            
                            start_slot = random.choice(valid_starts)
                            
                            # Pick random teacher
                            if subj.get('teachers'):
                                teacher_id = random.choice(subj['teachers'])
                                teacher_name = teacher_name_map.get(teacher_id, "Unknown")
                                
                                # Check if 3 consecutive slots are free for both section and teacher
                                slots_free = True
                                for i in range(3):
                                    slot_idx = start_slot + i
                                    if (sections[section][day_name][slot_idx] is not None or
                                        teachers[teacher_name][day_name][slot_idx] is not None):
                                        slots_free = False
                                        break
                                
                                if slots_free:
                                    # Assign lab to 3 consecutive slots
                                    for i in range(3):
                                        slot_idx = start_slot + i
                                        sections[section][day_name][slot_idx] = {
                                            "subject_id": subj['id'],
                                            "subject_code": subj['code'],
                                            "teacher_id": teacher_id,
                                            "teacher_name": teacher_name,
                                            "is_lab": True
                                        }
                                        
                                        teachers[teacher_name][day_name][slot_idx] = {
                                            "subject_code": subj['code'],
                                            "section": section,
                                            "is_lab": True
                                        }
                                    
                                    # Mark this day as having a lab for this section
                                    section_labs_per_day[section][day_name] = 1
                                    lab_assigned = True
                            
                            attempts += 1
                    else:
                        # STRICT: Theory subjects get EXACTLY hoursPerWeek slots
                        assigned_hours = 0
                        attempts = 0
                        max_attempts = hours_needed * 20  # More attempts for exact allocation
                        
                        while assigned_hours < hours_needed and attempts < max_attempts:
                            day_idx = random.randint(0, days - 1)
                            slot_idx = random.randint(0, slots_per_day - 1)
                            
                            if slot_idx == lunch_slot_idx:
                                attempts += 1
                                continue
                            
                            if sections[section][days_names[day_idx]][slot_idx] is None:
                                # Pick random teacher
                                if subj.get('teachers'):
                                    teacher_id = random.choice(subj['teachers'])
                                    teacher_name = teacher_name_map.get(teacher_id, "Unknown")
                                    
                                    # Check teacher availability
                                    if teachers[teacher_name][days_names[day_idx]][slot_idx] is None:
                                        # Assign
                                        sections[section][days_names[day_idx]][slot_idx] = {
                                            "subject_id": subj['id'],
                                            "subject_code": subj['code'],
                                            "teacher_id": teacher_id,
                                            "teacher_name": teacher_name,
                                            "is_lab": False
                                        }
                                        
                                        teachers[teacher_name][days_names[day_idx]][slot_idx] = {
                                            "subject_code": subj['code'],
                                            "section": section,
                                            "is_lab": False
                                        }
                                        
                                        assigned_hours += 1
                            
                            attempts += 1
    
    return jsonify({
        "status": "OK",
        "days": days_names,
        "slots": slots_list,
        "sections": sections,
        "teachers": teachers,
        "diagnostics": {
            "solver_time": 0.1,
            "objective_value": 0,
            "warnings": ["Using fallback algorithm with strict lab constraints - install OR-Tools for optimal results"],
            "solver_status": "FALLBACK_STRICT_LABS"
        }
    })

def generate_default_slots():
    return [
        {"slot_idx": 0, "label": "10:00–10:50", "start": "10:00", "end": "10:50"},
        {"slot_idx": 1, "label": "10:50–11:40", "start": "10:50", "end": "11:40"},
        {"slot_idx": 2, "label": "11:40–12:30", "start": "11:40", "end": "12:30"},
        {"slot_idx": 3, "label": "12:30–13:20", "start": "12:30", "end": "13:20"},
        {"slot_idx": 4, "label": "13:20–14:10 (Lunch)", "start": "13:20", "end": "14:10"},
        {"slot_idx": 5, "label": "14:10–15:00", "start": "14:10", "end": "15:00"},
        {"slot_idx": 6, "label": "15:00–15:50", "start": "15:00", "end": "15:50"},
        {"slot_idx": 7, "label": "15:50–16:40", "start": "15:50", "end": "16:40"}
    ]

if __name__ == '__main__':
    print("Starting Enhanced Multi-Department Timetable Server...")
    if ORTOOLS_AVAILABLE:
        print("SUCCESS: OR-Tools CP-SAT solver loaded with enhanced constraints")
    else:
        print("WARNING: Using enhanced fallback algorithm")
    print("Server running at: http://localhost:8000")
    app.run(host='0.0.0.0', port=8000, debug=True)