"""Rebuild the web data for every team: python build.py"""
import shutil
import subprocess
import sys
from pathlib import Path

import pandas as pd

TEAMS = ["Cloud9", "Cloud9 GC", "Sentinels", "Leviatan", "FlyQuest Red"]
SKIP = {"fracture"}  # attackers start on both sides, so the layout logic fails
web = Path(__file__).resolve().parent / "web"

# Clear old output so removed data does not linger
for old in web.glob("*.json"):
    old.unlink()
for folder in web.iterdir():
    if folder.is_dir():
        shutil.rmtree(folder)

for team in TEAMS:
    print(f"\n=== {team}", flush=True)
    subprocess.run([sys.executable, "loader.py", team], check=True)
    casts = pd.read_csv(f"data/{team.lower().replace(' ', '_')}_casts.csv")
    for name in sorted(set(casts["map"]) - SKIP):
        subprocess.run([sys.executable, "tells.py", name, team], check=False,
                       stdout=subprocess.DEVNULL)
print("\nDone")