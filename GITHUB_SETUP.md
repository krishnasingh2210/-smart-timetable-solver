# GitHub Setup Instructions

## Prerequisites
- Install Git: https://git-scm.com/download/windows
- Create GitHub account: https://github.com

## Steps to Upload to GitHub

### 1. Create Repository on GitHub
1. Go to https://github.com
2. Click "New repository" (green button)
3. Repository name: `smart-timetable-solver`
4. Description: `Multi-Department College Timetable System - SIH 2024`
5. Keep it Public
6. **DO NOT** initialize with README (we already have files)
7. Click "Create repository"

### 2. Upload Your Code

#### Option A: Using Command Line
```bash
# Navigate to your project folder
cd "d:\SIH\sih_project_25"

# Initialize git
git init

# Add all files
git add .

# Create first commit
git commit -m "Initial commit: Smart Timetable Solver - SIH 2024"

# Add remote (replace YOUR_USERNAME)
git remote add origin https://github.com/YOUR_USERNAME/smart-timetable-solver.git

# Push to GitHub
git branch -M main
git push -u origin main
```

#### Option B: Using GitHub Desktop
1. Download GitHub Desktop: https://desktop.github.com
2. Install and sign in
3. Click "Add an Existing Repository from your Hard Drive"
4. Choose folder: `d:\SIH\sih_project_25`
5. Click "Publish repository"

### 3. Verify Upload
- Go to your GitHub repository
- Check all files are uploaded
- README.md should display the project description

## Repository Structure
```
smart-timetable-solver/
├── backend/
│   ├── simple_app.py
│   ├── requirements_simple.txt
│   └── ...
├── index.html
├── script.js
├── style.css
├── README.md
└── ...
```

## Next Steps
- Share repository link: `https://github.com/YOUR_USERNAME/smart-timetable-solver`
- Add collaborators if needed
- Create issues for future features
- Set up GitHub Pages for live demo (optional)