"""Sanity check: plot where casts happened on one map."""
import sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

name = sys.argv[1] if len(sys.argv) > 1 else "lotus"
df = pd.read_csv("data/cloud9_gc_casts.csv")
df = df[df["map"] == name]
if df.empty:
    sys.exit(f"No casts on {name!r}")

fig, axes = plt.subplots(1, 2, figsize=(14, 7), sharex=True, sharey=True)
for ax, side in zip(axes, ["attacker", "defender"]):
    part = df[df["side"] == side]
    ax.scatter(df["x"], df["y"], s=3, c="lightgrey")
    ax.scatter(part["x"], part["y"], s=5, alpha=0.5)
    ax.set_title(f"{name}: {side} ({len(part)} casts)")
    ax.set_aspect("equal")
plt.tight_layout()
plt.savefig(f"data/{name}.png", dpi=110)
print(f"saved data/{name}.png")