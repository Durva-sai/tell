# Tell: VALORANT anti-strat scouting that checks its own patterns

**Live demo:** https://durva-sai.github.io/tell/

Entry for the Cloud9 x JetBrains Sky’s The Limit Hackathon 2026, Category 1.

## The problem

A coach preparing for an opponent needs to know what that team does predictably on defence. A heatmap shows where things happened, but not whether the habit is still there in later matches.

## What Tell does

- Pick a team and a map.
- See repeated early ability casts, with the spot the player stood on.
- See whether each habit **held**, **grew** or **faded** between older and newer games.
- See how often it appears on pistol, low-buy and full-buy rounds.
- Open a printable **match card** with up to three tells.

Example: Cloud9 on Lotus (January to August 2025). A Cypher Trapwire spot at C appeared in 8 of 14 older rounds and 9 of 15 newer rounds.

## Method

1. Use defence casts from the buy phase or the first 20 seconds of a round.
2. Treat casts by the same agent and ability within 5 metres as one spot.
3. Split the games in which that agent was played into an older and a newer half.
4. Find spots in the older half (at least 4 rounds), then count them in the newer half.
5. Label a change of less than 10 percentage points “Held”; otherwise “Grew” or “Faded”.

Buy types: rounds 1 and 13 are pistol rounds. Other rounds are “full” at 20,000 credits or more of team equipment, and “low” below that.

The match card needs at least 10 rounds in each half, excludes faded tells and casts seen in 90% or more of both halves, and requires 30% or more of newer rounds.

## Limits

- A spot is where the player **stood**, not where the ability landed.
- Some samples are small. Maps with fewer than 5 games show a warning.
- The match card ranks tells using the newer games, so its picks are not an independent test.
- Counter suggestions are general advice by ability type. They are not measured from the data.
- Results mix opponents, patches and possibly roster changes.
- Site letters are not yet verified for Abyss, Ascent, Bind, Breeze, Corrode, Icebox and Sunset.
- Fracture is not supported.

## Run it

The GRID data is licensed for the hackathon and is **not** in this repository. Get it from [the official starter repository](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter) and place that folder next to this one, under `/workspaces` (the layout in GitHub Codespaces).

```bash
pip install zstandard pandas
python build.py
python -m http.server 8000 --directory web
```

The web page holds only aggregated counts and a coarse map outline.

## Built with

- Python and pandas for the analysis
- Plain JavaScript, HTML and CSS for the web page
- GitHub Codespaces and GitHub Pages

## How AI was used

- **JetBrains Junie** wrote the first version of the web screen and made its layout improvements, from written prompts.
- **Claude** (Anthropic), in a chat, helped plan the project and wrote the data loader, tell detection, team selector and match card.
- I ran each step, checked the results, confirmed the site names and published the site.

Match data provided by GRID. This project is not endorsed by Riot Games.