"""Builds the data files of the repair-auction model.

Inputs:
  --stats      fantacalcio.it "statistiche-serie-a" page (HTML saved by fetch-fantacalcio.mjs)
  --rigoristi  fantacalcio.it "rigoristi-serie-a" page (HTML)
  --calendar   openfootball Serie A season JSON (football.json, it.1.json)

Outputs (in --out, default public/data):
  stats.json   per-player season statistics, matched to public/data/listone.json ids
  serie-a.json Serie A teams (codes, penalty and set-piece takers) and the full fixture list

Usage:
  python scripts/asta/build_asta_data.py --stats S.html --rigoristi R.html \
      --calendar it.1.json [--fetched-at 2026-12-20] [--out public/data]
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import unicodedata
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# Serie A 2026/27: code, name as used by listone.json, openfootball name.
TEAMS = [
    ("ATA", "Atalanta", "Atalanta BC"),
    ("BOL", "Bologna", "Bologna FC 1909"),
    ("CAG", "Cagliari", "Cagliari Calcio"),
    ("COM", "Como", "Como 1907"),
    ("FIO", "Fiorentina", "ACF Fiorentina"),
    ("FRO", "Frosinone", "Frosinone Calcio"),
    ("GEN", "Genoa", "Genoa CFC"),
    ("INT", "Inter", "FC Internazionale Milano"),
    ("JUV", "Juventus", "Juventus FC"),
    ("LAZ", "Lazio", "SS Lazio"),
    ("LEC", "Lecce", "US Lecce"),
    ("MIL", "Milan", "AC Milan"),
    ("MON", "Monza", "AC Monza"),
    ("NAP", "Napoli", "SSC Napoli"),
    ("PAR", "Parma", "Parma Calcio 1913"),
    ("ROM", "Roma", "AS Roma"),
    ("SAS", "Sassuolo", "US Sassuolo Calcio"),
    ("TOR", "Torino", "Torino FC"),
    ("UDI", "Udinese", "Udinese Calcio"),
    ("VEN", "Venezia", "Venezia FC"),
]
CODE_BY_NAME = {name: code for code, name, _ in TEAMS}
CODE_BY_OPENFOOTBALL = {of: code for code, _, of in TEAMS}


def norm(name: str) -> str:
    """ASCII-folded, lowercase, without spaces, dots, apostrophes and hyphens."""
    folded = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[\s.'’`-]", "", folded.lower())


def text(fragment: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", fragment)).strip()


def num(value: str) -> float:
    value = value.strip().replace(",", ".")
    return float(value) if value not in ("", "-") else 0.0


def parse_stats(source: str) -> list[dict]:
    rows = re.findall(r'<tr class="player-row[^"]*"(.*?)</tr>', source, re.S)
    players = []
    for row in rows:
        name_match = re.search(r'<a class="player-name[^"]*"[^>]*>\s*<span>(.*?)</span>', row, re.S)
        role_match = re.search(r'data-filter-role-classic="([a-z])"', row)
        if not name_match or not role_match:
            raise ValueError("Unexpected statistics row layout")
        cells = {
            key: text(value)
            for key, value in re.findall(r'<td[^>]*data-col-key="(\w+)"[^>]*>(.*?)</td>', row, re.S)
        }
        scored, taken = (cells.get("rig") or "0 / 0").split("/")
        players.append(
            {
                "name": text(name_match.group(1)),
                "team": cells["sq"].upper(),
                "role": role_match.group(1).upper(),
                "pv": int(num(cells["pg"])),
                "mv": num(cells["mv"]),
                "fm": num(cells["mfv"]),
                "gol": int(num(cells["gol"])),
                "gs": int(num(cells["gs"])),
                "rigS": int(num(scored)),
                "rigT": int(num(taken)),
                "ass": int(num(cells["ass"])),
                "amm": int(num(cells["amm"])),
                "esp": int(num(cells["esp"])),
            }
        )
    return players


def parse_rigoristi(source: str) -> dict[str, dict[str, list[str]]]:
    takers: dict[str, dict[str, list[str]]] = {}
    cards = re.split(r'<div id="team-\d+" class="card team-card">', source)[1:]
    for card in cards:
        team = text(re.search(r'<span class="team-name">(.*?)</span>', card, re.S).group(1))
        lists = re.findall(r'<ol class="pill-list ranked[^"]*">(.*?)</ol>', card, re.S)
        names = [
            [text(n) for n in re.findall(r'<a class="player-name[^"]*"[^>]*>\s*<span>(.*?)</span>', ol, re.S)]
            for ol in lists
        ]
        takers[CODE_BY_NAME[team]] = {
            "rigori": names[0] if names else [],
            "piazzati": names[1] if len(names) > 1 else [],
        }
    return takers


def parse_calendar(data: dict) -> list[dict]:
    matches = []
    for match in data["matches"]:
        matchday = int(re.search(r"\d+", match["round"]).group())
        entry = {
            "md": matchday,
            "date": match["date"],
            "home": CODE_BY_OPENFOOTBALL[match["team1"]],
            "away": CODE_BY_OPENFOOTBALL[match["team2"]],
        }
        score = (match.get("score") or {}).get("ft")
        if score:
            entry["score"] = score
        matches.append(entry)
    matches.sort(key=lambda m: (m["md"], m["date"], m["home"]))
    return matches


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--stats", required=True, type=Path)
    parser.add_argument("--rigoristi", required=True, type=Path)
    parser.add_argument("--calendar", required=True, type=Path)
    parser.add_argument("--fetched-at", default=date.today().isoformat())
    parser.add_argument("--out", type=Path, default=ROOT / "public" / "data")
    args = parser.parse_args()

    listone = json.loads((ROOT / "public" / "data" / "listone.json").read_text(encoding="utf-8"))
    by_key = {}
    for player in listone:
        by_key.setdefault((norm(player["name"]), CODE_BY_NAME[player["team"]]), player["id"])

    stats = parse_stats(args.stats.read_text(encoding="utf-8"))
    takers = parse_rigoristi(args.rigoristi.read_text(encoding="utf-8"))
    calendar = parse_calendar(json.loads(args.calendar.read_text(encoding="utf-8")))

    if len(stats) < 400:
        raise SystemExit(f"Only {len(stats)} statistics rows: the page layout probably changed.")
    if len(takers) != 20:
        raise SystemExit(f"Found takers for {len(takers)} teams instead of 20.")
    if len(calendar) != 380:
        raise SystemExit(f"Calendar has {len(calendar)} matches instead of 380.")

    # Matches played per team: the most votes any player has, or the goalkeepers' votes
    # added up (a substituted goalkeeper can make that one too many, hence the cap).
    most_votes: dict[str, int] = {}
    keeper_votes: dict[str, int] = {}
    for player in stats:
        team = player["team"]
        most_votes[team] = max(most_votes.get(team, 0), player["pv"])
        if player["role"] == "P":
            keeper_votes[team] = keeper_votes.get(team, 0) + player["pv"]
        player["id"] = by_key.get((norm(player["name"]), team))
    cap = max(most_votes.values())
    games = {team: max(n, min(keeper_votes.get(team, 0), cap)) for team, n in most_votes.items()}

    matched_ids = {p["id"] for p in stats if p["id"]}
    missing = [p["id"] for p in listone if p["id"] not in matched_ids]

    stats_out = {
        "source": "https://www.fantacalcio.it/statistiche-serie-a",
        "fetchedAt": args.fetched_at,
        "teamGames": dict(sorted(games.items())),
        "players": stats,
    }
    serie_a_out = {
        "season": "2026/27",
        "sources": [
            "https://www.fantacalcio.it/rigoristi-serie-a",
            "https://github.com/openfootball/football.json",
        ],
        "fetchedAt": args.fetched_at,
        "teams": [
            {"code": code, "name": name, **takers[code]} for code, name, _ in TEAMS
        ],
        "matches": calendar,
    }
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "stats.json").write_text(
        json.dumps(stats_out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    (args.out / "serie-a.json").write_text(
        json.dumps(serie_a_out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    print(f"stats: {len(stats)} rows, {len(matched_ids)} matched to the listone")
    print(f"listone players without statistics: {len(missing)} {missing[:20]}")
    print(f"serie-a: {len(calendar)} matches, takers for {len(takers)} teams")
    return 0


if __name__ == "__main__":
    sys.exit(main())
