"""Find repeated early defensive casts and check them on later games."""
import sys
import pandas as pd

TEAM_FILE = "data/cloud9_gc_casts.csv"
RADIUS = 500      # game units (5 m): casts this close count as the same spot
MIN_ROUNDS = 4    # ignore anything seen fewer times in the older games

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

df = pd.read_csv(TEAM_FILE)
df = df[(df["map"] == name) & (df.side == "defender")]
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
            older=f"{max(hits)}/{old_total}",
            newer=f"{len(rounds(new[dist(new, x, y) <= RADIUS]))}/{new_total}",
            rate=max(hits) / old_total))
        old = old[dist(old, x, y) > RADIUS]

if not results:
    sys.exit("Nothing repeated often enough")
out = pd.DataFrame(results).sort_values("rate", ascending=False).drop(columns="rate")
print(out.head(12).to_string(index=False))