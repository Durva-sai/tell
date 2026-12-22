# tell

`loader.py` extracts one team's ability casts and Operator rounds from GRID
event feeds and writes them as CSV files.

## Requirements

- Python 3
- The `zstandard` package:

  ```sh
  python -m pip install zstandard
  ```

- A GRID data directory containing `val/series.csv` and the compressed JSONL
  event and ability-supplement files referenced by that CSV.

By default, the loader looks for data in
`/workspaces/stl-hackathon-2026-grid-starter`. Pass a different data directory
as the second argument if yours is elsewhere.

## Run

From this repository, run:

```sh
python loader.py "Cloud9 GC" /path/to/grid-data
```

The first argument is the team name; it defaults to `Cloud9 GC` if omitted.
The loader selects series whose `teams` field contains that exact team name.
The second argument is the data directory and defaults to the path above.

The loader writes `data/<team>_casts.csv` and
`data/<team>_operators.csv` under the current working directory, using a
lowercase team name with spaces replaced by underscores. To keep generated CSV
files out of this repository, run it from a separate output directory, for
example:

```sh
mkdir -p /tmp/grid-output
cd /tmp/grid-output
python /path/to/tell/loader.py "Cloud9 GC" /path/to/grid-data
```

The casts CSV contains event, player, ability, timing, position, and aim
columns. The operators CSV records player and map details for rounds where a
team player holds an Operator at the start of live play. If no rows are found
for an output, the loader prints a message and does not create that CSV.