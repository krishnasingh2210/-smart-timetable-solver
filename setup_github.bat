@echo off
echo Setting up GitHub repository for Smart Timetable Solver...

echo.
echo Step 1: Initialize git repository
git init

echo.
echo Step 2: Add all files
git add .

echo.
echo Step 3: Create initial commit
git commit -m "Initial commit: Smart Timetable Solver - SIH 2024"

echo.
echo Step 4: Add remote repository (replace YOUR_USERNAME with your GitHub username)
echo git remote add origin https://github.com/YOUR_USERNAME/smart-timetable-solver.git

echo.
echo Step 5: Push to GitHub (run this after creating repository on GitHub)
echo git branch -M main
echo git push -u origin main

echo.
echo Instructions:
echo 1. Create a new repository on GitHub named 'smart-timetable-solver'
echo 2. Replace YOUR_USERNAME in the commands above with your GitHub username
echo 3. Run the git remote add command
echo 4. Run the git push commands

pause