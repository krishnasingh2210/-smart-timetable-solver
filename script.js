// Smart Timetable Scheduler - Simple Version
class SmartTimetableScheduler {
    constructor() {
        this.masterData = {
            teachers: [],
            subjects: [],
            departments: [],
            classrooms: [],
            settings: {
                days: 5,
                slotsPerDay: 8,
                lunchSlotIdx: 4,
                slotLabels: [
                    "10:00–10:50", "10:50–11:40", "11:40–12:30", "12:30–13:20",
                    "13:20–14:10 (Lunch)", "14:10–15:00", "15:00–15:50", "15:50–16:40"
                ]
            }
        };
        this.currentTimetable = null;
        this.currentUser = {
            role: 'admin', // admin, teacher, student, public
            name: 'Demo User',
            email: 'demo@example.com',
            teacherId: null,
            section: null
        };
        this.init();
    }

    $(id) { return document.getElementById(id); }
    generateId() { return 'id_' + Math.random().toString(36).substr(2, 9); }

    // Storage
    saveToStorage() {
        localStorage.setItem('masterData', JSON.stringify(this.masterData));
    }

    loadFromStorage() {
        const data = localStorage.getItem('masterData');
        if (data) {
            this.masterData = { ...this.masterData, ...JSON.parse(data) };
        }
    }

    // Export/Import Functions
    exportData() {
        try {
            const data = {
                teachers: JSON.parse(localStorage.getItem('masterData') || '{}').teachers || [],
                subjects: JSON.parse(localStorage.getItem('masterData') || '{}').subjects || [],
                departments: JSON.parse(localStorage.getItem('masterData') || '{}').departments || [],
                classrooms: JSON.parse(localStorage.getItem('masterData') || '{}').classrooms || [],
                exportDate: new Date().toISOString(),
                version: '2.0'
            };
            
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `timetable-data-${new Date().toISOString().split('T')[0]}.json`;
            a.click();
            
            this.showMessage('Data exported successfully', 'success');
        } catch (error) {
            this.showMessage('Export failed: ' + error.message, 'error');
        }
    }

    importData() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        
        input.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = JSON.parse(e.target.result);
                    
                    if (!data.teachers || !data.subjects || !data.departments) {
                        throw new Error('Invalid file format - missing required data');
                    }
                    
                    if (confirm('This will replace all current data. Continue?')) {
                        this.masterData.teachers = data.teachers || [];
                        this.masterData.subjects = data.subjects || [];
                        this.masterData.departments = data.departments || [];
                        this.masterData.classrooms = data.classrooms || [];
                        
                        this.saveToStorage();
                        this.renderAll();
                        this.showMessage('Data imported successfully', 'success');
                    }
                } catch (error) {
                    this.showMessage('Import failed: ' + error.message, 'error');
                }
            };
            reader.readAsText(file);
        };
        
        input.click();
    }

    // Master Data Management
    addTeacher() {
        const name = this.$('teacherName').value.trim();
        if (!name) {
            this.showMessage('Please enter teacher name', 'error');
            return;
        }

        if (this.masterData.teachers.find(t => t.name === name)) {
            this.showMessage('Teacher already exists', 'error');
            return;
        }

        this.masterData.teachers.push({
            id: this.generateId(),
            name: name
        });

        this.saveToStorage();
        this.$('teacherName').value = '';
        this.renderAll();
        this.showMessage('Teacher added successfully', 'success');
    }

    removeTeacher(id) {
        const teacher = this.masterData.teachers.find(t => t.id === id);
        if (!teacher) return;
        
        if (!confirm(`Delete teacher "${teacher.name}"?`)) return;
        
        try {
            // Check dependencies
            const assignedSubjects = this.masterData.subjects.filter(s => s.teachers && s.teachers.includes(id));
            if (assignedSubjects.length > 0) {
                const subjectNames = assignedSubjects.map(s => s.code).join(', ');
                this.showMessage(`Cannot delete teacher. Remove from subjects first: ${subjectNames}`, 'error');
                return;
            }

            this.masterData.teachers = this.masterData.teachers.filter(t => t.id !== id);
            this.saveToStorage();
            this.renderAll();
            this.showMessage('Teacher deleted successfully', 'success');
        } catch (error) {
            console.error('Delete error:', error);
            this.showMessage('Failed to delete teacher: ' + error.message, 'error');
        }
    }

    addSubject() {
        console.log('Add Subject button clicked'); // Debug log
        const code = this.$('subjectCode').value.trim().toUpperCase();
        const name = this.$('subjectName').value.trim();
        const type = this.$('subjectType').value;
        const hours = parseInt(this.$('hoursPerWeek').value) || 3;
        
        // Get selected teachers from checkboxes
        const teacherCheckboxes = document.querySelectorAll('#teacherCheckboxes input[type="checkbox"]:checked');
        const teachers = Array.from(teacherCheckboxes).map(cb => cb.value);
        
        // Get selected departments from checkboxes
        const deptCheckboxes = document.querySelectorAll('#departmentCheckboxes input[type="checkbox"]:checked');
        const departments = Array.from(deptCheckboxes).map(cb => cb.value);

        // Validation
        if (!code || !name) {
            this.showMessage('Please enter subject code and name', 'error');
            return;
        }

        if (teachers.length === 0) {
            this.showMessage('Please select at least one teacher', 'error');
            return;
        }

        if (departments.length === 0) {
            this.showMessage('Please select at least one department', 'error');
            return;
        }

        if (this.masterData.subjects.find(s => s.code === code)) {
            this.showMessage('Subject code already exists', 'error');
            return;
        }

        // Lab validation - enforce 3 hours for labs
        const finalHours = type === 'lab' ? 3 : hours;
        
        // Check if hours exceed available slots
        const availableSlots = this.masterData.settings.days * (this.masterData.settings.slotsPerDay - 1); // -1 for lunch
        if (finalHours > availableSlots) {
            this.showMessage('Too many hours requested. Please reduce subject hours.', 'error');
            return;
        }

        this.masterData.subjects.push({
            id: this.generateId(),
            code: code,
            name: name,
            type: type,
            hoursPerWeek: finalHours,
            teachers: teachers,
            departments: departments
        });

        this.saveToStorage();
        this.clearSubjectForm();
        this.renderAll();
        this.showMessage('Subject added successfully', 'success');
    }

    removeSubject(id) {
        const subject = this.masterData.subjects.find(s => s.id === id);
        if (!subject) return;
        
        if (!confirm(`Delete subject "${subject.code} - ${subject.name}"?`)) return;
        
        try {
            this.masterData.subjects = this.masterData.subjects.filter(s => s.id !== id);
            this.saveToStorage();
            this.renderAll();
            this.showMessage('Subject deleted successfully', 'success');
        } catch (error) {
            console.error('Delete error:', error);
            this.showMessage('Failed to delete subject: ' + error.message, 'error');
        }
    }

    addDepartment() {
        const name = this.$('departmentName').value.trim().toUpperCase();
        const sectionsInput = this.$('departmentSections').value.trim();
        
        if (!name || !sectionsInput) {
            this.showMessage('Please enter department name and sections', 'error');
            return;
        }

        if (this.masterData.departments.find(d => d.name === name)) {
            this.showMessage('Department already exists', 'error');
            return;
        }

        const sections = sectionsInput.split(',').map(s => `${name}-${s.trim()}`);

        this.masterData.departments.push({
            id: this.generateId(),
            name: name,
            sections: sections
        });

        this.saveToStorage();
        this.$('departmentName').value = '';
        this.$('departmentSections').value = '';
        this.renderAll();
        this.showMessage('Department added successfully', 'success');
    }

    addClassroom() {
        const name = this.$('classroomName').value.trim();
        const capacity = parseInt(this.$('classroomCapacity').value) || 30;
        const type = this.$('classroomType').value;
        
        if (!name) {
            this.showMessage('Please enter classroom name', 'error');
            return;
        }

        if (this.masterData.classrooms.find(c => c.name === name)) {
            this.showMessage('Classroom already exists', 'error');
            return;
        }

        this.masterData.classrooms.push({
            id: this.generateId(),
            name: name,
            capacity: capacity,
            type: type
        });

        this.saveToStorage();
        this.$('classroomName').value = '';
        this.$('classroomCapacity').value = '30';
        this.$('classroomType').value = 'regular';
        this.renderAll();
        this.showMessage('Classroom added successfully', 'success');
    }

    removeClassroom(id) {
        const classroom = this.masterData.classrooms.find(c => c.id === id);
        if (!classroom) return;
        
        if (!confirm(`Delete classroom "${classroom.name}"?`)) return;
        
        try {
            this.masterData.classrooms = this.masterData.classrooms.filter(c => c.id !== id);
            this.saveToStorage();
            this.renderAll();
            this.showMessage('Classroom deleted successfully', 'success');
        } catch (error) {
            console.error('Delete error:', error);
            this.showMessage('Failed to delete classroom: ' + error.message, 'error');
        }
    }

    removeDepartment(id) {
        const dept = this.masterData.departments.find(d => d.id === id);
        if (!dept) return;
        
        if (!confirm(`Delete department "${dept.name}" and all its sections?`)) return;
        
        try {
            // Check dependencies
            const assignedSubjects = this.masterData.subjects.filter(s => 
                s.departments && s.departments.includes(dept.name)
            );
            if (assignedSubjects.length > 0) {
                const subjectNames = assignedSubjects.map(s => s.code).join(', ');
                this.showMessage(`Cannot delete department. Remove from subjects first: ${subjectNames}`, 'error');
                return;
            }

            this.masterData.departments = this.masterData.departments.filter(d => d.id !== id);
            this.saveToStorage();
            this.renderAll();
            this.showMessage('Department deleted successfully', 'success');
        } catch (error) {
            console.error('Delete error:', error);
            this.showMessage('Failed to delete department: ' + error.message, 'error');
        }
    }

    // Enhanced Validation with Detailed Diagnostics
    validateMasterData() {
        const errors = [];
        const warnings = [];
        const suggestions = [];

        if (this.masterData.teachers.length === 0) {
            errors.push('Please add teachers in Manage Data first');
            suggestions.push('Add at least 2-3 teachers to enable timetable generation');
        }

        if (this.masterData.subjects.length === 0) {
            errors.push('Please add subjects in Manage Data first');
            suggestions.push('Add subjects with proper hours per week (theory: 1-6, lab: exactly 3)');
        }

        if (this.masterData.departments.length === 0) {
            errors.push('No departments added');
            suggestions.push('Add departments with sections (e.g., CSE with sections A,B)');
        }

        // Detailed section-wise validation
        this.masterData.departments.forEach(dept => {
            dept.sections.forEach(section => {
                let sectionHours = 0;
                let sectionLabs = 0;
                const sectionSubjects = [];
                
                this.masterData.subjects.forEach(subject => {
                    if (subject.departments && subject.departments.includes(dept.name)) {
                        sectionHours += subject.hoursPerWeek;
                        sectionSubjects.push(subject.code);
                        
                        if (subject.type === 'lab') {
                            sectionLabs++;
                            if (subject.hoursPerWeek !== 3) {
                                errors.push(`Lab ${subject.code} must have exactly 3 hours per week, currently has ${subject.hoursPerWeek}`);
                                suggestions.push(`Change ${subject.code} hours to 3 or change type to theory`);
                            }
                        }
                    }
                });
                
                // Check slot availability per section
                const availableSlots = this.masterData.settings.days * (this.masterData.settings.slotsPerDay - 1);
                if (sectionHours > availableSlots) {
                    errors.push(`Section ${section}: ${sectionHours} hours required but only ${availableSlots} slots available`);
                    suggestions.push(`Reduce total subject hours by ${sectionHours - availableSlots} for section ${section}`);
                }
                
                // Check lab daily limit
                if (sectionLabs > this.masterData.settings.days) {
                    errors.push(`Section ${section}: ${sectionLabs} labs but only ${this.masterData.settings.days} days available (max 1 lab per day)`);
                    suggestions.push(`Reduce lab subjects for section ${section} to max ${this.masterData.settings.days}`);
                }
                
                // Teacher workload check
                const teacherLoads = {};
                this.masterData.subjects.forEach(subject => {
                    if (subject.departments && subject.departments.includes(dept.name)) {
                        subject.teachers.forEach(teacherId => {
                            const teacher = this.masterData.teachers.find(t => t.id === teacherId);
                            if (teacher) {
                                teacherLoads[teacher.name] = (teacherLoads[teacher.name] || 0) + subject.hoursPerWeek;
                            }
                        });
                    }
                });
                
                Object.entries(teacherLoads).forEach(([teacherName, load]) => {
                    const maxLoad = this.masterData.settings.days * (this.masterData.settings.slotsPerDay - 1);
                    if (load > maxLoad * 0.8) { // Warn at 80% capacity
                        warnings.push(`Teacher ${teacherName} has high workload: ${load} hours (${Math.round(load/maxLoad*100)}% capacity)`);
                        if (load > maxLoad) {
                            errors.push(`Teacher ${teacherName} overloaded: ${load} hours exceeds max ${maxLoad}`);
                            suggestions.push(`Add co-teacher for ${teacherName} or reduce subject hours`);
                        }
                    }
                });
            });
        });

        // Subject validation
        this.masterData.subjects.forEach(subject => {
            if (!subject.teachers || subject.teachers.length === 0) {
                errors.push(`Subject ${subject.code} has no teachers assigned`);
                suggestions.push(`Assign at least one teacher to ${subject.code}`);
            }
            
            if (!subject.departments || subject.departments.length === 0) {
                errors.push(`Subject ${subject.code} has no departments assigned`);
                suggestions.push(`Assign ${subject.code} to at least one department`);
            }
            
            if (subject.hoursPerWeek < 1 || subject.hoursPerWeek > 8) {
                warnings.push(`Subject ${subject.code} has unusual hours per week: ${subject.hoursPerWeek}`);
            }
        });

        return { errors, warnings, suggestions };
    }

    // Timetable Generation
    async generateTimetable() {
        const validation = this.validateMasterData();
        
        if (validation.errors.length > 0) {
            this.showMessage(`Cannot generate: ${validation.errors.join(', ')}`, 'error');
            return;
        }

        const generateBtn = this.$('generateBtn');
        const statusDiv = this.$('generateStatus');
        
        generateBtn.disabled = true;
        generateBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating...';
        statusDiv.textContent = 'Solving with OR-Tools constraints...';
        statusDiv.className = 'status-message info';
        statusDiv.style.display = 'block';

        try {
            const requestData = {
                teachers: this.masterData.teachers,
                subjects: this.masterData.subjects,
                departments: this.masterData.departments,
                days: this.masterData.settings.days,
                slots_per_day: this.masterData.settings.slotsPerDay,
                lunch_slot_idx: this.masterData.settings.lunchSlotIdx,
                timeout_seconds: 30
            };

            const response = await fetch('http://localhost:8000/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(requestData)
            });

            const result = await response.json();

            if (response.ok && result.status === 'OK') {
                this.currentTimetable = result;
                localStorage.setItem('currentTimetable', JSON.stringify(result));
                this.renderTimetables();
                this.switchTab('view');
                
                const diagnostics = result.diagnostics || {};
                const solverTime = diagnostics.solver_time || 0;
                
                this.showMessage(`✅ Timetable generated in ${solverTime.toFixed(2)}s`, 'success');
            } else {
                throw new Error(result.error || 'Generation failed');
            }
        } catch (error) {
            console.error('Generation error:', error);
            let errorMessage = 'Failed to generate timetable. ';
            
            if (error.message.includes('fetch')) {
                errorMessage += 'Please ensure backend server is running at http://localhost:8000';
            } else {
                errorMessage += error.message;
            }
            
            this.showMessage(errorMessage, 'error');
        } finally {
            generateBtn.disabled = false;
            generateBtn.innerHTML = '<i class="fas fa-magic"></i> Generate Timetable';
        }
    }

    // Rendering
    renderAll() {
        this.renderTeachers();
        this.renderSubjects();
        this.renderDepartments();
        this.renderClassrooms();
        this.updateDropdowns();
        this.updateCounts();
        // Only update validation status if we're on generate tab
        if (document.querySelector('#generate.active')) {
            this.updateValidationStatus();
        }
    }

    renderTeachers() {
        const container = this.$('teacherList');
        container.innerHTML = this.masterData.teachers.map(teacher => `
            <div class="data-item">
                <div class="item-info">
                    <div class="item-title">👨🏫 ${teacher.name}</div>
                </div>
                <button class="remove-btn" data-id="${teacher.id}" data-type="teacher">
                    <i class="fas fa-trash"></i> Remove
                </button>
            </div>
        `).join('');
    }

    renderSubjects() {
        const container = this.$('subjectList');
        container.innerHTML = this.masterData.subjects.map(subject => {
            const teacherNames = subject.teachers.map(tid => {
                const teacher = this.masterData.teachers.find(t => t.id === tid);
                return teacher ? teacher.name : 'Unknown';
            }).join(', ');

            const icon = subject.type === 'lab' ? '🧪' : '📚';
            const typeLabel = subject.type === 'lab' ? 'Lab (3hrs)' : `Theory (${subject.hoursPerWeek}hrs)`;

            return `
                <div class="data-item">
                    <div class="item-info">
                        <div class="item-title">${icon} ${subject.code} - ${subject.name}</div>
                        <div class="item-subtitle">${typeLabel} | ${teacherNames} | ${subject.departments.join(', ')}</div>
                    </div>
                    <div class="item-actions">
                        <button class="edit-btn" data-id="${subject.id}" data-type="subject">
                            <i class="fas fa-edit"></i> Edit
                        </button>
                        <button class="remove-btn" data-id="${subject.id}" data-type="subject">
                            <i class="fas fa-trash"></i> Remove
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    renderDepartments() {
        const container = this.$('departmentList');
        container.innerHTML = this.masterData.departments.map(dept => `
            <div class="data-item">
                <div class="item-info">
                    <div class="item-title">🏢 ${dept.name}</div>
                    <div class="item-subtitle">Sections: ${dept.sections.join(', ')}</div>
                </div>
                <div class="item-actions">
                    <button class="edit-btn" data-id="${dept.id}" data-type="department">
                        <i class="fas fa-edit"></i> Edit
                    </button>
                    <button class="remove-btn" data-id="${dept.id}" data-type="department">
                        <i class="fas fa-trash"></i> Remove
                    </button>
                </div>
            </div>
        `).join('');
    }

    renderClassrooms() {
        const container = this.$('classroomList');
        if (!container) return; // Only render if container exists
        
        container.innerHTML = this.masterData.classrooms.map(classroom => {
            const typeIcon = classroom.type === 'lab' ? '🧪' : classroom.type === 'auditorium' ? '🎭' : '🏫';
            return `
                <div class="data-item">
                    <div class="item-info">
                        <div class="item-title">${typeIcon} ${classroom.name}</div>
                        <div class="item-subtitle">Capacity: ${classroom.capacity} | Type: ${classroom.type}</div>
                    </div>
                    <div class="item-actions">
                        <button class="remove-btn" data-id="${classroom.id}" data-type="classroom">
                            <i class="fas fa-trash"></i> Remove
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    updateDropdowns() {
        // Update teacher checkboxes
        const teacherContainer = this.$('teacherCheckboxes');
        if (teacherContainer) {
            teacherContainer.innerHTML = this.masterData.teachers.map(t => `
                <div class="checkbox-item">
                    <input type="checkbox" id="teacher_${t.id}" value="${t.id}">
                    <label for="teacher_${t.id}">${t.name}</label>
                </div>
            `).join('');
        }

        // Update department checkboxes
        const deptContainer = this.$('departmentCheckboxes');
        if (deptContainer) {
            deptContainer.innerHTML = this.masterData.departments.map(d => `
                <div class="checkbox-item">
                    <input type="checkbox" id="dept_${d.id}" value="${d.name}">
                    <label for="dept_${d.id}">${d.name}</label>
                </div>
            `).join('');
        }
    }
    
    selectAllDepartments() {
        const checkboxes = document.querySelectorAll('#departmentCheckboxes input[type="checkbox"]');
        const allChecked = Array.from(checkboxes).every(cb => cb.checked);
        
        checkboxes.forEach(cb => {
            cb.checked = !allChecked;
        });
        
        // Update button text
        const btn = this.$('selectAllDepts');
        btn.textContent = allChecked ? 'Select All' : 'Deselect All';
    }

    updateCounts() {
        const sectionsCount = this.masterData.departments.reduce((sum, dept) => sum + dept.sections.length, 0);
        
        if (this.$('teacherCount')) this.$('teacherCount').textContent = this.masterData.teachers.length;
        if (this.$('subjectCount')) this.$('subjectCount').textContent = this.masterData.subjects.length;
        if (this.$('departmentCount')) this.$('departmentCount').textContent = this.masterData.departments.length;
        if (this.$('classroomCount')) this.$('classroomCount').textContent = this.masterData.classrooms.length;
        if (this.$('genTeacherCount')) this.$('genTeacherCount').textContent = this.masterData.teachers.length;
        if (this.$('genSubjectCount')) this.$('genSubjectCount').textContent = this.masterData.subjects.length;
        if (this.$('genSectionCount')) this.$('genSectionCount').textContent = sectionsCount;
    }

    updateValidationStatus() {
        const validation = this.validateMasterData();
        const statusDiv = this.$('validationStatus');
        
        if (!statusDiv) return;
        
        let html = '';
        
        if (validation.errors.length > 0) {
            html += `<div class="status-message error">
                <strong>❌ Errors (${validation.errors.length}):</strong>
                <ul>${validation.errors.map(e => `<li>${e}</li>`).join('')}</ul>
            </div>`;
        }
        
        if (validation.warnings.length > 0) {
            html += `<div class="status-message warning">
                <strong>⚠️ Warnings (${validation.warnings.length}):</strong>
                <ul>${validation.warnings.map(w => `<li>${w}</li>`).join('')}</ul>
            </div>`;
        }
        
        if (validation.suggestions.length > 0) {
            html += `<div class="status-message info">
                <strong>💡 Suggestions:</strong>
                <ul>${validation.suggestions.map(s => `<li>${s}</li>`).join('')}</ul>
            </div>`;
        }
        
        if (validation.errors.length === 0 && validation.warnings.length === 0) {
            html = `<div class="status-message success">✅ Ready to generate timetable</div>`;
        }
        
        statusDiv.innerHTML = html;
    }

    clearSubjectForm() {
        this.$('subjectCode').value = '';
        this.$('subjectName').value = '';
        this.$('hoursPerWeek').value = '3';
        this.$('subjectType').value = 'theory';
        
        // Clear teacher checkboxes
        document.querySelectorAll('#teacherCheckboxes input[type="checkbox"]').forEach(cb => {
            cb.checked = false;
        });
        
        // Clear department checkboxes
        document.querySelectorAll('#departmentCheckboxes input[type="checkbox"]').forEach(cb => {
            cb.checked = false;
        });
        
        // Reset select all button
        const btn = this.$('selectAllDepts');
        if (btn) btn.textContent = 'Select All';
        
        // Reset add button
        const addBtn = this.$('addSubject');
        addBtn.innerHTML = '<i class="fas fa-plus"></i> Add Subject';
        addBtn.onclick = () => this.addSubject();
    }

    // Timetable Rendering
    renderTimetables() {
        if (!this.currentTimetable) return;
        this.renderStudentTimetables();
        this.renderTeacherTimetables();
        
        // Apply role-based filtering after rendering
        setTimeout(() => {
            this.updateRoleSpecificElements();
        }, 100);
    }

    renderStudentTimetables() {
        const container = this.$('studentTimetable');
        const { sections, days, slots } = this.currentTimetable;

        container.innerHTML = Object.keys(sections).map(sectionName => {
            const sectionData = sections[sectionName];
            
            return `
                <div class="section-timetable">
                    <h4>📚 ${sectionName}</h4>
                    <table class="timetable-grid">
                        <thead>
                            <tr>
                                <th>Time</th>
                                ${days.map(day => `<th>${day}</th>`).join('')}
                            </tr>
                        </thead>
                        <tbody>
                            ${slots.map((slot, slotIdx) => `
                                <tr>
                                    <td class="time-slot">${slot.label || this.masterData.settings.slotLabels[slotIdx] || `Slot ${slotIdx + 1}`}</td>
                                    ${days.map(day => {
                                        const cell = sectionData[day][slotIdx];
                                        if (!cell) return '<td class="free-cell">Free</td>';
                                        
                                        if (cell.is_lunch) return '<td class="lunch-cell">🍽️ LUNCH</td>';
                                        
                                        const cellClass = cell.is_lab ? 'lab-cell' : 'theory-cell';
                                        const icon = cell.is_lab ? '🧪' : '📚';
                                        const timeRange = this.getTimeRange(slotIdx, cell.is_lab);
                                        
                                        return `
                                            <td class="${cellClass}">
                                                <div>${icon} ${cell.subject_code}</div>
                                                <small>${cell.teacher_name}</small>
                                                <small class="time-range">${timeRange}</small>
                                            </td>
                                        `;
                                    }).join('')}
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }).join('');
    }

    renderTeacherTimetables() {
        const container = this.$('teacherTimetable');
        const { teachers, days, slots } = this.currentTimetable;

        container.innerHTML = Object.keys(teachers).map(teacherName => {
            const teacherData = teachers[teacherName];
            
            return `
                <div class="teacher-timetable">
                    <h4>👨🏫 ${teacherName}</h4>
                    <table class="timetable-grid">
                        <thead>
                            <tr>
                                <th>Time</th>
                                ${days.map(day => `<th>${day}</th>`).join('')}
                            </tr>
                        </thead>
                        <tbody>
                            ${slots.map((slot, slotIdx) => `
                                <tr>
                                    <td class="time-slot">${slot.label || this.masterData.settings.slotLabels[slotIdx] || `Slot ${slotIdx + 1}`}</td>
                                    ${days.map(day => {
                                        const cell = teacherData[day][slotIdx];
                                        if (!cell) return '<td class="free-cell">Free</td>';
                                        
                                        if (cell.is_lunch) return '<td class="lunch-cell">🍽️ LUNCH</td>';
                                        
                                        const cellClass = cell.is_lab ? 'lab-cell' : 'theory-cell';
                                        const icon = cell.is_lab ? '🧪' : '📚';
                                        const timeRange = this.getTimeRange(slotIdx, cell.is_lab);
                                        
                                        return `
                                            <td class="${cellClass}">
                                                <div>${icon} ${cell.subject_code}</div>
                                                <small>${cell.section}</small>
                                                <small class="time-range">${timeRange}</small>
                                            </td>
                                        `;
                                    }).join('')}
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }).join('');
    }

    // Navigation
    switchTab(tabName) {
        document.querySelectorAll('.nav-item').forEach(item => {
            item.classList.toggle('active', item.dataset.tab === tabName);
        });
        
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.toggle('active', content.id === tabName);
        });
        
        // Update validation status when switching to generate tab
        if (tabName === 'generate') {
            this.updateValidationStatus();
        }
    }

    // Utility
    showMessage(message, type) {
        const statusDiv = this.$('generateStatus');
        if (statusDiv) {
            statusDiv.textContent = message;
            statusDiv.className = `status-message ${type}`;
            statusDiv.style.display = 'block';
            
            if (type === 'success') {
                setTimeout(() => statusDiv.style.display = 'none', 3000);
            }
        }
        
        // Also show in validation status if available
        const validationDiv = this.$('validationStatus');
        if (validationDiv && type === 'error') {
            validationDiv.innerHTML = `<div class="status-message error">❌ ${message}</div>`;
        }
    }

    // Event Listeners
    setupEventListeners() {
        // Navigation
        document.querySelectorAll('.nav-item').forEach(item => {
            item.addEventListener('click', () => this.switchTab(item.dataset.tab));
        });

        // Master Data
        this.$('addTeacher')?.addEventListener('click', () => this.addTeacher());
        this.$('addDepartment')?.addEventListener('click', () => this.addDepartment());
        this.$('addClassroom')?.addEventListener('click', () => this.addClassroom());
        this.$('selectAllDepts')?.addEventListener('click', () => this.selectAllDepartments());
        
        // Add Subject with explicit binding
        const addSubjectBtn = this.$('addSubject');
        if (addSubjectBtn) {
            addSubjectBtn.addEventListener('click', (e) => {
                e.preventDefault();
                console.log('Subject button event triggered');
                this.addSubject();
            });
        } else {
            console.error('Add Subject button not found');
        }
        
        // Edit and Delete buttons
        document.addEventListener('click', (e) => {
            if (e.target.classList.contains('remove-btn') || e.target.closest('.remove-btn')) {
                const btn = e.target.classList.contains('remove-btn') ? e.target : e.target.closest('.remove-btn');
                const id = btn.getAttribute('data-id');
                const type = btn.getAttribute('data-type');
                
                if (type === 'teacher') {
                    this.removeTeacher(id);
                } else if (type === 'subject') {
                    this.removeSubject(id);
                } else if (type === 'department') {
                    this.removeDepartment(id);
                } else if (type === 'classroom') {
                    this.removeClassroom(id);
                }
            }
            
            if (e.target.classList.contains('edit-btn') || e.target.closest('.edit-btn')) {
                const btn = e.target.classList.contains('edit-btn') ? e.target : e.target.closest('.edit-btn');
                const id = btn.getAttribute('data-id');
                const type = btn.getAttribute('data-type');
                
                if (type === 'subject') {
                    this.editSubject(id);
                } else if (type === 'department') {
                    this.editDepartment(id);
                }
            }
        });

        // Generation
        this.$('generateBtn')?.addEventListener('click', () => this.generateTimetable());

        // View toggles
        this.$('showStudentView')?.addEventListener('click', () => {
            this.$('studentTimetable').style.display = 'block';
            this.$('teacherTimetable').style.display = 'none';
            this.$('showStudentView').classList.add('active');
            this.$('showTeacherView').classList.remove('active');
        });
        
        this.$('showTeacherView')?.addEventListener('click', () => {
            this.$('studentTimetable').style.display = 'none';
            this.$('teacherTimetable').style.display = 'block';
            this.$('showTeacherView').classList.add('active');
            this.$('showStudentView').classList.remove('active');
        });
        
        // Export functionality
        this.$('exportBtn')?.addEventListener('click', () => this.exportToPDF());
        this.$('exportDataBtn')?.addEventListener('click', () => this.exportData());
        this.$('importDataBtn')?.addEventListener('click', () => this.importData());

        // Login with role selection
        this.$('skipLogin')?.addEventListener('click', () => {
            this.setUserRole('admin');
        });
        
        this.$('loginAsAdmin')?.addEventListener('click', () => {
            this.setUserRole('admin', { name: 'Admin User', email: 'admin@college.edu' });
        });
        
        this.$('loginAsTeacher')?.addEventListener('click', () => {
            this.setUserRole('teacher', { name: 'Prof. Sharma', email: 'sharma@college.edu', teacherId: 'teacher_1' });
        });
        
        this.$('loginAsStudent')?.addEventListener('click', () => {
            this.setUserRole('student', { name: 'Student User', email: 'student@college.edu', section: 'CSE-A' });
        });
        
        this.$('loginAsPublic')?.addEventListener('click', () => {
            this.setUserRole('public', { name: 'Public Viewer', email: 'public@example.com' });
        });
        
        this.$('loginForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            this.setUserRole('admin');
        });

        this.$('logoutBtn')?.addEventListener('click', () => this.showLogin());
        this.$('darkModeToggle')?.addEventListener('click', () => this.toggleDarkMode());
    }

    // Role-based Access Control
    setUserRole(role, userData = {}) {
        this.currentUser.role = role;
        this.currentUser.name = userData.name || 'Demo User';
        this.currentUser.email = userData.email || 'demo@example.com';
        this.currentUser.teacherId = userData.teacherId || null;
        this.currentUser.section = userData.section || null;
        
        this.updateUIForRole();
        this.showApp();
    }
    
    updateUIForRole() {
        const role = this.currentUser.role;
        
        // Update user display
        if (this.$('userEmail')) {
            this.$('userEmail').textContent = `${this.currentUser.name} (${role.toUpperCase()})`;
        }
        
        // Show/hide navigation based on role
        const manageTab = document.querySelector('[data-tab="manage"]');
        const generateTab = document.querySelector('[data-tab="generate"]');
        const viewTab = document.querySelector('[data-tab="view"]');
        
        if (role === 'admin') {
            // Admin: Full access
            manageTab.style.display = 'flex';
            generateTab.style.display = 'flex';
            viewTab.style.display = 'flex';
        } else if (role === 'teacher') {
            // Teacher: Only view their timetable
            manageTab.style.display = 'none';
            generateTab.style.display = 'none';
            viewTab.style.display = 'flex';
            this.switchTab('view');
        } else if (role === 'student') {
            // Student: Only view section timetable
            manageTab.style.display = 'none';
            generateTab.style.display = 'none';
            viewTab.style.display = 'flex';
            this.switchTab('view');
        } else if (role === 'public') {
            // Public: Read-only view
            manageTab.style.display = 'none';
            generateTab.style.display = 'none';
            viewTab.style.display = 'flex';
            this.switchTab('view');
        }
        
        // Hide/show role-specific elements
        this.updateRoleSpecificElements();
    }
    
    updateRoleSpecificElements() {
        const role = this.currentUser.role;
        
        // Hide export/import for non-admin users
        const dataActions = document.querySelector('.data-actions');
        if (dataActions) {
            dataActions.style.display = role === 'admin' ? 'flex' : 'none';
        }
        
        // Hide generate button for non-admin users
        const generateBtn = this.$('generateBtn');
        if (generateBtn) {
            generateBtn.style.display = role === 'admin' ? 'block' : 'none';
        }
        
        // Filter timetable view based on role
        if (role === 'teacher' && this.currentUser.teacherId) {
            this.filterTeacherView();
        } else if (role === 'student' && this.currentUser.section) {
            this.filterStudentView();
        }
    }
    
    filterTeacherView() {
        // Show only current teacher's timetable
        const teacherName = this.currentUser.name;
        const teacherContainers = document.querySelectorAll('.teacher-timetable');
        
        teacherContainers.forEach(container => {
            const title = container.querySelector('h4');
            if (title && !title.textContent.includes(teacherName)) {
                container.style.display = 'none';
            }
        });
        
        // Force teacher view
        this.$('showTeacherView')?.click();
        
        // Hide student view button
        if (this.$('showStudentView')) {
            this.$('showStudentView').style.display = 'none';
        }
    }
    
    filterStudentView() {
        // Show only current student's section timetable
        const sectionName = this.currentUser.section;
        const sectionContainers = document.querySelectorAll('.section-timetable');
        
        sectionContainers.forEach(container => {
            const title = container.querySelector('h4');
            if (title && !title.textContent.includes(sectionName)) {
                container.style.display = 'none';
            }
        });
        
        // Force student view
        this.$('showStudentView')?.click();
        
        // Hide teacher view button
        if (this.$('showTeacherView')) {
            this.$('showTeacherView').style.display = 'none';
        }
    }

    showApp() {
        this.$('loginScreen').style.display = 'none';
        this.$('appScreen').style.display = 'block';
    }

    showLogin() {
        this.$('loginScreen').style.display = 'flex';
        this.$('appScreen').style.display = 'none';
    }
    
    toggleDarkMode() {
        document.body.classList.toggle('dark-mode');
        const isDark = document.body.classList.contains('dark-mode');
        const icon = this.$('darkModeToggle').querySelector('i');
        icon.className = isDark ? 'fas fa-sun' : 'fas fa-moon';
        localStorage.setItem('darkMode', isDark);
    }
    
    loadDarkMode() {
        const isDark = localStorage.getItem('darkMode') === 'true';
        if (isDark) {
            document.body.classList.add('dark-mode');
            const icon = this.$('darkModeToggle')?.querySelector('i');
            if (icon) icon.className = 'fas fa-sun';
        }
    }
    
    // Edit Functions
    
    editSubject(id) {
        const subject = this.masterData.subjects.find(s => s.id === id);
        if (!subject) return;
        
        // Fill form with current values
        this.$('subjectCode').value = subject.code;
        this.$('subjectName').value = subject.name;
        this.$('subjectType').value = subject.type;
        this.$('hoursPerWeek').value = subject.hoursPerWeek;
        
        // Check appropriate teachers
        document.querySelectorAll('#teacherCheckboxes input[type="checkbox"]').forEach(cb => {
            cb.checked = subject.teachers.includes(cb.value);
        });
        
        // Check appropriate departments
        document.querySelectorAll('#departmentCheckboxes input[type="checkbox"]').forEach(cb => {
            cb.checked = subject.departments.includes(cb.value);
        });
        
        // Change button to update mode
        const addBtn = this.$('addSubject');
        addBtn.innerHTML = '<i class="fas fa-save"></i> Update Subject';
        addBtn.onclick = () => this.updateSubject(id);
        
        // Scroll to form
        document.querySelector('.subject-form-enhanced').scrollIntoView({ behavior: 'smooth' });
    }
    
    editDepartment(id) {
        const dept = this.masterData.departments.find(d => d.id === id);
        if (!dept) return;
        
        const newName = prompt('Edit Department Name:', dept.name);
        if (newName && newName.trim() !== dept.name) {
            const newSections = prompt('Edit Sections (comma separated):', dept.sections.map(s => s.split('-')[1]).join(','));
            if (newSections) {
                const oldName = dept.name;
                dept.name = newName.trim().toUpperCase();
                dept.sections = newSections.split(',').map(s => `${dept.name}-${s.trim()}`);
                
                // Update subjects that reference this department
                this.masterData.subjects.forEach(subject => {
                    const index = subject.departments.indexOf(oldName);
                    if (index !== -1) {
                        subject.departments[index] = dept.name;
                    }
                });
                
                this.saveToStorage();
                this.renderAll();
                this.showMessage('Department updated successfully', 'success');
            }
        }
    }
    
    updateSubject(id) {
        const subject = this.masterData.subjects.find(s => s.id === id);
        if (!subject) return;
        
        const code = this.$('subjectCode').value.trim().toUpperCase();
        const name = this.$('subjectName').value.trim();
        const type = this.$('subjectType').value;
        const hours = parseInt(this.$('hoursPerWeek').value) || 3;
        
        // Get selected teachers and departments
        const teacherCheckboxes = document.querySelectorAll('#teacherCheckboxes input[type="checkbox"]:checked');
        const teachers = Array.from(teacherCheckboxes).map(cb => cb.value);
        
        const deptCheckboxes = document.querySelectorAll('#departmentCheckboxes input[type="checkbox"]:checked');
        const departments = Array.from(deptCheckboxes).map(cb => cb.value);
        
        // Validation
        if (!code || !name || teachers.length === 0 || departments.length === 0) {
            this.showMessage('Please fill all fields', 'error');
            return;
        }
        
        // Check if code exists in other subjects
        const existingSubject = this.masterData.subjects.find(s => s.code === code && s.id !== id);
        if (existingSubject) {
            this.showMessage('Subject code already exists', 'error');
            return;
        }
        
        // Update subject
        subject.code = code;
        subject.name = name;
        subject.type = type;
        subject.hoursPerWeek = type === 'lab' ? 3 : hours;
        subject.teachers = teachers;
        subject.departments = departments;
        
        this.saveToStorage();
        this.clearSubjectForm();
        this.renderAll();
        this.showMessage('Subject updated successfully', 'success');
        
        // Reset button
        const addBtn = this.$('addSubject');
        addBtn.innerHTML = '<i class="fas fa-plus"></i> Add Subject';
        addBtn.onclick = () => this.addSubject();
    }
    
    // Export to PDF functionality
    exportToPDF() {
        if (!this.currentTimetable) {
            this.showMessage('No timetable to export. Generate one first.', 'error');
            return;
        }
        
        try {
            // Simple export - open print dialog
            const printWindow = window.open('', '_blank');
            const timetableHTML = this.generatePrintableHTML();
            
            printWindow.document.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>Timetable Export</title>
                    <style>
                        body { font-family: Arial, sans-serif; margin: 20px; }
                        table { border-collapse: collapse; width: 100%; margin: 20px 0; }
                        th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
                        th { background-color: #f2f2f2; }
                        .lab-cell { background-color: #f3e8ff; }
                        .theory-cell { background-color: #dbeafe; }
                        .lunch-cell { background-color: #fed7aa; }
                        h2 { color: #333; margin-top: 30px; }
                        @media print { body { margin: 0; } }
                    </style>
                </head>
                <body>
                    ${timetableHTML}
                </body>
                </html>
            `);
            
            printWindow.document.close();
            printWindow.focus();
            setTimeout(() => printWindow.print(), 500);
            
            this.showMessage('Export window opened. Use Ctrl+P to print or save as PDF.', 'success');
        } catch (error) {
            this.showMessage('Export failed. Please try again.', 'error');
        }
    }
    
    getTimeRange(slotIdx, isLab = false) {
        const slotLabels = this.masterData.settings.slotLabels;
        if (slotIdx >= slotLabels.length) return `Slot ${slotIdx + 1}`;
        
        if (isLab && slotIdx + 2 < slotLabels.length) {
            // Lab spans 3 slots - show range
            const startTime = slotLabels[slotIdx].split('–')[0];
            const endTime = slotLabels[slotIdx + 2].split('–')[1];
            return `${startTime}–${endTime}`;
        }
        
        return slotLabels[slotIdx];
    }
    
    generatePrintableHTML() {
        if (!this.currentTimetable) return '';
        
        const { sections, teachers, days, slots } = this.currentTimetable;
        let html = '<h1>Smart Timetable - Export</h1>';
        
        // Section timetables
        html += '<h2>Section Timetables</h2>';
        Object.keys(sections).forEach(sectionName => {
            const sectionData = sections[sectionName];
            html += `<h3>${sectionName}</h3>`;
            html += '<table>';
            html += '<tr><th>Time</th>';
            days.forEach(day => html += `<th>${day}</th>`);
            html += '</tr>';
            
            slots.forEach((slot, slotIdx) => {
                html += '<tr>';
                const timeLabel = slot.label || this.masterData.settings.slotLabels[slotIdx] || `Slot ${slotIdx + 1}`;
                html += `<td><strong>${timeLabel}</strong></td>`;
                days.forEach(day => {
                    const cell = sectionData[day][slotIdx];
                    if (!cell) {
                        html += '<td>Free</td>';
                    } else if (cell.is_lunch) {
                        html += '<td class="lunch-cell">LUNCH</td>';
                    } else {
                        const cellClass = cell.is_lab ? 'lab-cell' : 'theory-cell';
                        const timeRange = this.getTimeRange(slotIdx, cell.is_lab);
                        html += `<td class="${cellClass}">${cell.subject_code}<br><small>${cell.teacher_name}</small><br><small>${timeRange}</small></td>`;
                    }
                });
                html += '</tr>';
            });
            html += '</table>';
        });
        
        // Teacher timetables
        html += '<h2>Teacher Timetables</h2>';
        Object.keys(teachers).forEach(teacherName => {
            const teacherData = teachers[teacherName];
            html += `<h3>${teacherName}</h3>`;
            html += '<table>';
            html += '<tr><th>Time</th>';
            days.forEach(day => html += `<th>${day}</th>`);
            html += '</tr>';
            
            slots.forEach((slot, slotIdx) => {
                html += '<tr>';
                const timeLabel = slot.label || this.masterData.settings.slotLabels[slotIdx] || `Slot ${slotIdx + 1}`;
                html += `<td><strong>${timeLabel}</strong></td>`;
                days.forEach(day => {
                    const cell = teacherData[day][slotIdx];
                    if (!cell) {
                        html += '<td>Free</td>';
                    } else if (cell.is_lunch) {
                        html += '<td class="lunch-cell">LUNCH</td>';
                    } else {
                        const cellClass = cell.is_lab ? 'lab-cell' : 'theory-cell';
                        const timeRange = this.getTimeRange(slotIdx, cell.is_lab);
                        html += `<td class="${cellClass}">${cell.subject_code}<br><small>${cell.section}</small><br><small>${timeRange}</small></td>`;
                    }
                });
                html += '</tr>';
            });
            html += '</table>';
        });
        
        return html;
    }

    init() {
        document.addEventListener('DOMContentLoaded', () => {
            this.loadFromStorage();
            this.loadDarkMode();
            this.setupEventListeners();
            this.renderAll();
            
            // Load saved timetable if exists
            const savedTimetable = localStorage.getItem('currentTimetable');
            if (savedTimetable) {
                this.currentTimetable = JSON.parse(savedTimetable);
            }
        });
    }
}

const scheduler = new SmartTimetableScheduler();
window.scheduler = scheduler;