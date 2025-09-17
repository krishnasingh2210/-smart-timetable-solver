// Demo data population script
function populateDemoData() {
    const scheduler = window.scheduler;
    
    // Clear existing data
    scheduler.masterData = {
        teachers: [],
        subjects: [],
        departments: [],
        classrooms: [],
        settings: scheduler.masterData.settings
    };
    
    // Add demo teachers
    const teachers = [
        'Prof. Sharma',
        'Dr. Kumar',
        'Prof. Gupta',
        'Dr. Singh',
        'Prof. Patel',
        'Dr. Verma'
    ];
    
    teachers.forEach(name => {
        scheduler.masterData.teachers.push({
            id: scheduler.generateId(),
            name: name
        });
    });
    
    // Add demo departments
    const departments = [
        { name: 'CSE', sections: ['A', 'B'] },
        { name: 'AIML', sections: ['A'] },
        { name: 'IT', sections: ['A', 'B'] }
    ];
    
    departments.forEach(dept => {
        scheduler.masterData.departments.push({
            id: scheduler.generateId(),
            name: dept.name,
            sections: dept.sections.map(s => `${dept.name}-${s}`)
        });
    });
    
    // Add demo classrooms
    const classrooms = [
        { name: 'Room 101', capacity: 60, type: 'regular' },
        { name: 'Room 102', capacity: 60, type: 'regular' },
        { name: 'Lab 201', capacity: 30, type: 'lab' },
        { name: 'Lab 202', capacity: 30, type: 'lab' },
        { name: 'Auditorium', capacity: 200, type: 'auditorium' }
    ];
    
    classrooms.forEach(room => {
        scheduler.masterData.classrooms.push({
            id: scheduler.generateId(),
            name: room.name,
            capacity: room.capacity,
            type: room.type
        });
    });
    
    // Add demo subjects
    const subjects = [
        { code: 'DBMS', name: 'Database Management Systems', type: 'theory', hours: 4, teachers: ['Prof. Sharma'], departments: ['CSE', 'IT'] },
        { code: 'OS', name: 'Operating Systems', type: 'theory', hours: 3, teachers: ['Dr. Kumar'], departments: ['CSE', 'IT'] },
        { code: 'ML', name: 'Machine Learning', type: 'theory', hours: 4, teachers: ['Prof. Gupta'], departments: ['CSE', 'AIML'] },
        { code: 'AI', name: 'Artificial Intelligence', type: 'theory', hours: 3, teachers: ['Dr. Singh'], departments: ['AIML'] },
        { code: 'DBMS_LAB', name: 'Database Lab', type: 'lab', hours: 3, teachers: ['Prof. Sharma'], departments: ['CSE', 'IT'] },
        { code: 'ML_LAB', name: 'Machine Learning Lab', type: 'lab', hours: 3, teachers: ['Prof. Gupta'], departments: ['CSE', 'AIML'] },
        { code: 'NETWORKS', name: 'Computer Networks', type: 'theory', hours: 3, teachers: ['Prof. Patel'], departments: ['CSE', 'IT'] },
        { code: 'DSA', name: 'Data Structures & Algorithms', type: 'theory', hours: 4, teachers: ['Dr. Verma'], departments: ['CSE', 'IT'] }
    ];
    
    subjects.forEach(subj => {
        // Find teacher IDs
        const teacherIds = subj.teachers.map(teacherName => {
            const teacher = scheduler.masterData.teachers.find(t => t.name === teacherName);
            return teacher ? teacher.id : null;
        }).filter(id => id !== null);
        
        scheduler.masterData.subjects.push({
            id: scheduler.generateId(),
            code: subj.code,
            name: subj.name,
            type: subj.type,
            hoursPerWeek: subj.hours,
            teachers: teacherIds,
            departments: subj.departments
        });
    });
    
    // Save and refresh
    scheduler.saveToStorage();
    scheduler.renderAll();
    
    console.log('Demo data populated successfully!');
    alert('Demo data has been loaded! You can now generate a timetable.');
}

// Add button to populate demo data
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        const dataActions = document.querySelector('.data-actions');
        if (dataActions) {
            const demoBtn = document.createElement('button');
            demoBtn.className = 'btn-secondary';
            demoBtn.innerHTML = '<i class="fas fa-magic"></i> Load Demo Data';
            demoBtn.onclick = populateDemoData;
            dataActions.appendChild(demoBtn);
        }
    }, 1000);
});