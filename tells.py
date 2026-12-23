"""Find repeated early defensive casts and check them on later games."""
import json
import math
import sys
from pathlib import Path

import pandas as pd

RADIUS = 500      # game units (5 m): casts this close count as the same spot
MIN_ROUNDS = 4    # ignore anything seen fewer times in the older games
GRID_SIZE = 200

# Site letters from left to right, attacker spawn at the bottom.
# Add a map here only after checking it against a labelled map.
LETTERS = {"haven": "CBA", "lotus": "CBA", "pearl": "BA",
           "split": "BA", "summit": "BA"}
THREE_SITES = {"haven", "lotus"}

name = sys.argv[1] if len(sys.argv) > 1 else "lotus"
TEAM = sys.argv[2] if len(sys.argv) > 2 else "Cloud9 GC"
SLUG = TEAM.lower().replace(" ", "_")
TEAM_FILE = f"data/{SLUG}_casts.csv"
ROOT = Path(__file__).resolve().parent / "web"
WEB = ROOT / SLUG
(WEB / f"{name}.json").unlink(missing_ok=True)  # never leave an outdated page
marks = pd.read_csv(TEAM_FILE.replace("casts", "marks"))
marks = marks[marks["map"] == name]
if marks.empty:
    sys.exit(f"No data for {name!r}")

# "Up" runs from attacker spawn to defender spawn, snapped to 90 degrees
spawn = marks[marks.kind != "plant"].groupby("kind")[["x", "y"]].mean()
dx, dy = spawn.loc["defender"] - spawn.loc["attacker"]
ux, uy = (math.copysign(1, dx), 0) if abs(dx) >= abs(dy) else (0, math.copysign(1, dy))

def turn(x, y):
    """Return (up, right) so that every map has attackers at the bottom."""
    return x * ux + y * uy, -x * uy + y * ux

def cluster(points, k):
    """Small k-means with a repeatable farthest-point start."""
    centres = [points[0]]
    while len(centres) < k:
        centres.append(max(points, key=lambda p: min(math.dist(p, c) for c in centres)))
    for _ in range(30):
        groups = [[] for _ in centres]
        for p in points:
            groups[min(range(k), key=lambda i: math.dist(p, centres[i]))].append(p)
        centres = [tuple(sum(v) / len(g) for v in zip(*g)) if g else c
                   for g, c in zip(groups, centres)]
    return centres

plants = list(marks[marks.kind == "plant"][["x", "y"]].itertuples(index=False, name=None))
count = 3 if name in THREE_SITES else 2
if len(plants) < count:
    sys.exit(f"Not enough plants on {name!r}")
centres = sorted(cluster(plants, count), key=lambda c: turn(*c)[1])
letters = LETTERS.get(name, "123"[:count])
SITES = dict(zip(letters, centres))

def dist(df, x, y):
    return ((df.x - x) ** 2 + (df.y - y) ** 2) ** 0.5

def area(x, y):
    site, (sx, sy) = min(SITES.items(),
                         key=lambda s: (x - s[1][0]) ** 2 + (y - s[1][1]) ** 2)
    near = ((x - sx) ** 2 + (y - sy) ** 2) ** 0.5 < 1500
    label = site if site.isalpha() else f"site {site}"
    if near:
        return f"{site} site" if site.isalpha() else label
    return f"toward {label}"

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
up, right = turn(map_casts.x, map_casts.y)
cells = occupied_cells(map_casts.assign(x=up, y=right))
df = map_casts[map_casts.side == "defender"]
buys = pd.read_csv(TEAM_FILE.replace("casts", "rounds"))
buys = buys[(buys["map"] == name) & (buys.side == "defender")]
kind = {(r.game_id, r["round"]): r.buy for _, r in buys.iterrows()}
operator_path = Path(TEAM_FILE.replace("casts", "operators"))
if operator_path.exists():
    operator_rows = pd.read_csv(operator_path)
    operator_rows = operator_rows[(operator_rows["map"] == name) &
                                  (operator_rows.side == "defender")]
    operator_totals = (operator_rows.groupby("agent").size().rename("count")
                       .reset_index().sort_values(["count", "agent"], ascending=[False, True]))
    operators = [
        {"agent": row.agent, "count": int(row["count"])}
        for _, row in operator_totals.iterrows()
    ]
else:
    operators = []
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
            spot={k: int(round(float(v))) for k, v in zip("xy", turn(x, y))},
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
    "team": TEAM,
    "side": "defender",
    "games": len(games),
    "first": df.date.min(),
    "last": df.date.max(),
    "grid_size": GRID_SIZE,
    "cells": cells,
    "sites": [
        {"label": label, "x": round(turn(x, y)[0]), "y": round(turn(x, y)[1])}
        for label, (x, y) in SITES.items()
    ],
    "operators": operators,
    "tells": [
        {key: value for key, value in result.items() if key != "rate"}
        for result in results
    ],
}
out_path = WEB / f"{name}.json"
if not results:
    sys.exit(0)  # too little data: no page for this map
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
print(f"{len(results)} tells -> {out_path.relative_to(ROOT.parent)}")
# teams.json tells the web page which teams and maps exist
index_path = ROOT / "teams.json"
index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else {}
maps = sorted(set(index.get(SLUG, {}).get("maps", [])) | {name})
index[SLUG] = {"name": TEAM, "maps": maps}
index_path.write_text(json.dumps(index, indent=2) + "\n", encoding="utf-8")