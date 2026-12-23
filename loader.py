"""Pull one team's ability casts and Operator rounds out of the GRID feeds."""
import csv, json, sys
from datetime import datetime
from pathlib import Path
import zstandard

DATA = Path("/workspaces/stl-hackathon-2026-grid-starter")
if len(sys.argv) > 2:
    DATA = Path(sys.argv[2])
TEAM = sys.argv[1] if len(sys.argv) > 1 else "Cloud9 GC"
OUT = Path("data")

def lines(path):
    with zstandard.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            yield json.loads(line)

def when(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00"))

def load_series(row):
    supplement = {}
    if row["ability_supplement"]:
        for s in lines(DATA / row["ability_supplement"]):
            # For other quality flags the interpolated position is unreliable
            if s["grid_event_id"] and s["quality"] == "ok":
                supplement[s["grid_event_id"]] = s["interpolated"]
    casts, ops, buys, marks = [], [], [], []
    game_id = map_name = None
    rnd, live_since, players = 0, None, {}
    for env in lines(DATA / row["file"]):
        for ev in env["events"]:
            kind = ev["type"]
            if kind == "series-!started-game":  # abandoned map: drop it
                bad = ev["target"]["id"]
                casts = [c for c in casts if c["game_id"] != bad]
                ops = [o for o in ops if o["game_id"] != bad]
                buys = [b for b in buys if b["game_id"] != bad]
                marks = [m for m in marks if m["game_id"] != bad]
                continue
            if kind == "series-started-game":
                game_id, rnd = ev["target"]["id"], 0
            if kind == "game-started-round":
                rnd, live_since = int(ev["target"]["id"].split("-")[-1]), None
            if ev.get("includesFullState"):
                for g in ev.get("seriesState", {}).get("games", []):
                    if g["id"] != game_id:
                        continue
                    map_name = g["map"]["name"]
                    for t in g["teams"]:
                        if t["name"] == TEAM:
                            loadout, side = t["loadoutValue"], t["side"]
                        for p in t["players"]:
                            players[p["id"]] = dict(
                                team=t["name"], side=t["side"], player=p["name"],
                                agent=p["character"]["name"],
                                items=[i["id"] for i in p.get("inventory", {}).get("items", [])],
                                pos=p.get("position"))
            base = dict(series_id=row["series_id"], date=row["scheduled_start"][:10],
                        game_id=game_id, map=map_name, round=rnd)
            if kind == "round-ended-freezetime":
                live_since = when(env["occurredAt"])
                # Rounds 1 and 13 are pistols; 20,000 is about 4,000 per player
                buy = "pistol" if rnd in (1, 13) else "full" if loadout >= 20000 else "low"
                buys.append({**base, "side": side, "buy": buy})
                for p in players.values():
                    if p["pos"]:
                        marks.append({**base, "kind": p["side"], "x": round(p["pos"]["x"]),
                                      "y": round(p["pos"]["y"])})
                for p in players.values():
                    if p["team"] == TEAM and "operator" in p["items"] and p["pos"]:
                        ops.append({**base, "side": p["side"], "player": p["player"],
                                    "agent": p["agent"]})
            if kind == "player-completed-plantBomb":
                pos = ev["actor"]["state"].get("game", {}).get("position")
                if pos:
                    marks.append({**base, "kind": "plant", "x": round(pos["x"]), "y": round(pos["y"])})
            if kind == "player-used-ability":
                p = players.get(ev["actor"]["id"])
                s = supplement.get(ev["id"])
                if p and s and p["team"] == TEAM:
                    secs = (when(env["occurredAt"]) - live_since).total_seconds() if live_since else None
                    casts.append({**base, "side": p["side"], "player": p["player"],
                                  "agent": p["agent"], "ability": ev["target"]["id"],
                                  "seconds": None if secs is None else round(secs, 1),
                                  "x": round(s["position"]["x"]), "y": round(s["position"]["y"]),
                                  "aim_x": round(s["view"]["x"], 3), "aim_y": round(s["view"]["y"], 3)})
    return casts, ops, buys, marks

def save(name, rows):
    if not rows:
        print("no rows for", name)
        return
    OUT.mkdir(exist_ok=True)
    with open(OUT / name, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=rows[0].keys())
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} rows -> data/{name}")

with open(DATA / "val" / "series.csv", encoding="utf-8") as f:
    matches = [r for r in csv.DictReader(f) if TEAM in r["teams"].split(" vs ")]
if not matches:
    sys.exit(f"No matches found for {TEAM!r}")
all_casts, all_ops, all_buys, all_marks = [], [], [], []
for n, row in enumerate(matches, 1):
    print(f"[{n}/{len(matches)}] {row['teams']}", flush=True)
    c, o, b, m = load_series(row)
    all_casts += c
    all_ops += o
    all_buys += b
    all_marks += m
slug = TEAM.lower().replace(" ", "_")
save(f"{slug}_casts.csv", all_casts)
save(f"{slug}_operators.csv", all_ops)
save(f"{slug}_rounds.csv", all_buys)
save(f"{slug}_marks.csv", all_marks)