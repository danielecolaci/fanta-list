"""Compares two versions of public/data/stats.json and lists what changed most.

Usage: python scripts/asta/diff_stats.py OLD_stats.json NEW_stats.json [--top 15]
Prints the players with the biggest change in votes (pv) and fantamedia (fm), the ones
new to the statistics and the ones that disappeared (sold abroad, released...).
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def load(path: Path) -> dict[tuple[str, str], dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return {(p["name"], p["team"]): p for p in data["players"] if p["role"] != "P"}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("old", type=Path)
    parser.add_argument("new", type=Path)
    parser.add_argument("--top", type=int, default=15)
    args = parser.parse_args()
    old, new = load(args.old), load(args.new)

    common = [key for key in new if key in old]
    by_fm = sorted(common, key=lambda k: new[k]["fm"] - old[k]["fm"])
    by_pv = sorted(common, key=lambda k: new[k]["pv"] - old[k]["pv"])

    def show(title: str, keys: list) -> None:
        print(f"\n{title}")
        for key in keys:
            o, n = old[key], new[key]
            print(f"  {key[0]} ({key[1]}): Pv {o['pv']}→{n['pv']}  FM {o['fm']}→{n['fm']}")

    show("Fantamedia in crescita", list(reversed(by_fm))[: args.top])
    show("Fantamedia in calo", by_fm[: args.top])
    show("Meno partite a voto aggiunte (possibili infortuni o panchine)", by_pv[: args.top])
    added = [key for key in new if key not in old]
    gone = [key for key in old if key not in new]
    print(f"\nNuovi nelle statistiche ({len(added)}): {', '.join(f'{n} ({t})' for n, t in added)}")
    print(f"Spariti dalle statistiche ({len(gone)}): {', '.join(f'{n} ({t})' for n, t in gone)}")


if __name__ == "__main__":
    main()
