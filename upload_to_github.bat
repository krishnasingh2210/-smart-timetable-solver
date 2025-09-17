@echo off
cd /d "d:\SIH\sih_project_25"
git init
git add .
git commit -m "Initial commit: Smart Timetable Solver - SIH 2024"
git remote add origin https://github.com/krishnasingh2210/-smart-timetable-solver.git
git branch -M main
git push -u origin main
pause