"""Find repeated early defensive casts and check them on later games."""
import json
import math
import sys
from pathlib import Path

import pandas as pd

TEAM_FILE = "data/cloud9_gc_casts.csv"
RADIUS = 500      # game units (5 m): casts this close count as the same spot
MIN_ROUNDS = 4    # ignore anything seen fewer times in the older games
GRID_SIZE = 200

# Bomb site centres, estimated from plant positions
SITES = {"lotus": {"A": (7707, 6162), "B": (6676, 159), "C": (6390, -4768)}}

name = sys.argv[1] if len(sys.argv) > 1 else "lotus"
if name not in SITES:
    sys.exit(f"No site positions for {name!r} yet")

def dist(df, x, y):
    return ((df.x - x) ** 2 + (df.y - y) ** 2) ** 0.5

def area(x, y):
    site, (sx, sy) = min(SITES[name].items(),
                         key=lambda s: (x - s[1][0]) ** 2 + (y - s[1][1]) ** 2)
    near = ((x - sx) ** 2 + (y - sy) ** 2) ** 0.5 < 1500
    return f"{site} site" if near else f"toward {site}"

def rounds(df):
    return set(zip(df.game_id, df["round"]))

def occupied_cells(casts):
    positions = casts.dropna(subset=["x", "y"])
    return [
        {"x": x, "y": y}
        for x, y in sorted({
            (math.floor(float(row.x) / GRID_SIZE) * GRID_SIZE,
             math.floor(float(row.y) / GRID_SIZE) * GRID_SIZE)
            for row in positions.itertuples()
        })
    ]

casts = pd.read_csv(TEAM_FILE)
map_casts = casts[casts["map"] == name]
cells = occupied_cells(map_casts)
df = map_casts[map_casts.side == "defender"]
buys = pd.read_csv(TEAM_FILE.replace("casts", "rounds"))
buys = buys[(buys["map"] == name) & (buys.side == "defender")]
kind = {(r.game_id, r["round"]): r.buy for _, r in buys.iterrows()}
games = df.sort_values(["date", "series_id"]).game_id.drop_duplicates().tolist()
print(f"{name}: {len(games)} games, {len(rounds(df))} defence rounds")

# Buy phase (no time) or the first 20 seconds
early = df[df.seconds.isna() | (df.seconds <= 20)]
results = []
for (agent, ability), group in early.groupby(["agent", "ability"]):
    played = df[df.agent == agent].game_id.unique()
    ordered = [g for g in games if g in played]
    if len(ordered) < 2:
        continue
    old_games = ordered[: (len(ordered) + 1) // 2]
    new_games = ordered[len(old_games):]
    old = group[group.game_id.isin(old_games)]
    new = group[group.game_id.isin(new_games)]
    old_total = len(rounds(df[df.game_id.isin(old_games)]))
    new_total = len(rounds(df[df.game_id.isin(new_games)]))
    while len(old):
        hits = [len(rounds(old[dist(old, r.x, r.y) <= RADIUS])) for r in old.itertuples()]
        if max(hits) < MIN_ROUNDS:
            break
        best = old.iloc[hits.index(max(hits))]
        x, y = best.x, best.y
        results.append(dict(
            agent=agent, ability=ability, area=area(x, y),
            spot={"x": int(round(float(x))), "y": int(round(float(y)))},
            older={"count": max(hits), "total": old_total},
            newer={"count": len(rounds(new[dist(new, x, y) <= RADIUS])),
                   "total": new_total},
            rate=max(hits) / old_total))
        # Split by buy type over all games: older/newer would be too thin
        seen = rounds(group[dist(group, x, y) <= RADIUS])
        all_played = rounds(df[df.game_id.isin(ordered)])
        for b in ["pistol", "low", "full"]:
            of_type = {k for k in all_played if kind.get(k) == b}
            results[-1][b] = {"count": len(seen & of_type), "total": len(of_type)}
        old = old[dist(old, x, y) > RADIUS]

results.sort(key=lambda result: result["rate"], reverse=True)
if results:
    display = []
    for result in results:
        row = {key: result[key] for key in ("agent", "ability", "area")}
        row.update({key: f'{result[key]["count"]}/{result[key]["total"]}'
                    for key in ("older", "newer", "pistol", "low", "full")})
        display.append(row)
    print(pd.DataFrame(display).head(12).to_string(index=False))
else:
    print("Nothing repeated often enough")

payload = {
    "map": name,
    "team": "Cloud9 GC",
    "side": "defender",
    "grid_size": GRID_SIZE,
    "cells": cells,
    "sites": [
        {"label": label, "x": x, "y": y}
        for label, (x, y) in SITES[name].items()
    ],
    "tells": [
        {key: value for key, value in result.items() if key != "rate"}
        for result in results
    ],
}
out_path = Path(__file__).resolve().parent / "web" / f"{name}.json"
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
print(f"{len(results)} tells -> {out_path.relative_to(Path(__file__).resolve().parent)}")