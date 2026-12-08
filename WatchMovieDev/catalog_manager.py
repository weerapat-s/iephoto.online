#!/usr/bin/env python3
"""Merge catalog imports and maintain an inspectable, idempotent content history."""
import argparse
from copy import deepcopy
from datetime import datetime, timezone, timedelta
import hashlib
import json
from pathlib import Path
import re
import shutil
import tempfile
from urllib.parse import urlparse
from uuid import uuid4
from catalog_metadata import preserve_catalog_metadata, read_catalog

ROOT = Path(__file__).resolve().parent
HISTORY_PATH = Path('assets/metadata/catalog-history.json')
CONTENT_LOG = Path('CONTENT_CHANGELOG.md')


def source_urls(item):
    candidates = [item.get('sourceUrl')]
    candidates += [s.get('sourceUrl') for s in item.get('seasons', [])]
    candidates += [s.get('url') for s in item.get('sources', []) if isinstance(s, dict)]
    return sorted({u for u in candidates if isinstance(u, str) and urlparse(u).scheme in ('http', 'https') and urlparse(u).netloc})


def episode_keys(item):
    return {(str(season.get('seasonNumber', i + 1)), str(ep.get('epNumber', j + 1)))
            for i, season in enumerate(item.get('seasons', []))
            for j, ep in enumerate(season.get('episodes', []))}


def validate_catalog(items, previous=()):
    if not isinstance(items, list) or not items:
        raise ValueError('Catalog import must be a non-empty array')
    old_ids = {x['id'] for x in previous}
    ids = set()
    for item in items:
        if not isinstance(item, dict):
            raise ValueError('Every catalog entry must be an object')
        key = item.get('id', '')
        if not isinstance(key, str) or not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', key) or key in ids:
            raise ValueError(f'Invalid or duplicate catalog ID: {key}')
        ids.add(key)
        if item.get('type') not in ('movie', 'series', 'anime') or not isinstance(item.get('title'), str) or not item['title'].strip():
            raise ValueError(f'{key}: title and movie/series/anime type are required')
        seasons = item.get('seasons', [])
        if not isinstance(seasons, list) or any(not isinstance(s, dict) or not isinstance(s.get('episodes', []), list) for s in seasons):
            raise ValueError(f'{key}: invalid seasons or episodes')
        for season in seasons:
            numbers = set()
            for ep in season.get('episodes', []):
                if not isinstance(ep, dict) or ep.get('epNumber') is None or str(ep['epNumber']) in numbers:
                    raise ValueError(f'{key}: missing or duplicate episode number')
                numbers.add(str(ep['epNumber']))
                if not (ep.get('playerUrl') or ep.get('mediaUrl') or ep.get('servers')):
                    raise ValueError(f'{key}: episode requires a playable source')
        if key not in old_ids:
            for field in ('poster', 'backdrop', 'synopsis'):
                if not isinstance(item.get(field), str) or not item[field].strip():
                    raise ValueError(f'{key}: new titles require {field}')
            if not source_urls(item) or not episode_keys(item):
                raise ValueError(f'{key}: new titles require a source page and playable episodes; keep trailer-only promotions outside WATCH_DATA')


def entry_for(item, kind, recorded_at, reason='', previous=None):
    entry = {'kind': kind, 'itemId': item['id'], 'title': item.get('thaiTitle') or item['title'],
             'type': item['type'], 'recordedAt': recorded_at, 'addedAt': item.get('addedAt'),
             'catalogedAt': item.get('catalogedAt'), 'sources': source_urls(item),
             'episodeCount': len(episode_keys(item)), 'reason': reason}
    if previous:
        entry['addedEpisodes'] = len(episode_keys(item) - episode_keys(previous))
        entry['removedEpisodes'] = len(episode_keys(previous) - episode_keys(item))
    digest = json.dumps(entry, sort_keys=True, ensure_ascii=False).encode()
    entry['id'] = hashlib.sha256(digest).hexdigest()[:20]
    return entry


def baseline_history(items, recorded_on):
    return {'schemaVersion': 1, 'entries': [entry_for(item, 'baseline', recorded_on,
        'Initial catalog snapshot; original import date is unknown unless addedAt exists.') for item in items]}


def render_content_log(history):
    lines = ['# ประวัติการเพิ่มหนังและอัปเดตคลัง', '',
             '> สร้างอัตโนมัติจาก `assets/metadata/catalog-history.json` — อย่าแก้เฉพาะไฟล์นี้', '',
             'รายการ “คลังเดิม” เป็นการลงทะเบียนข้อมูลที่มีอยู่ ไม่ใช่หนังที่เพิ่งนำเข้าในวันบันทึก', '']
    labels = {'baseline': 'คลังเดิม', 'added': 'เพิ่มเรื่อง', 'updated': 'อัปเดตเรื่อง', 'removed': 'นำออก'}
    for event in reversed(history['entries']):
        title = event['title'].replace('\n', ' ').replace('\r', ' ')
        lines += [f"## {event['recordedAt']} · {labels.get(event['kind'], event['kind'])} · {title}", '',
                  f"- ID: `{event['itemId']}` · {event['type']} · {event['episodeCount']} ตอน",
                  f"- วันที่เพิ่มจริง: {event.get('addedAt') or 'ไม่ทราบ'}",
                  f"- พบในคลังครั้งแรก: {event.get('catalogedAt') or 'ไม่มีบันทึก'}"]
        if 'addedEpisodes' in event:
            lines.append(f"- ตอนที่เพิ่ม: {event['addedEpisodes']} · ตอนที่นำออก: {event['removedEpisodes']}")
        if event.get('reason'):
            lines.append(f"- บันทึก: {event['reason'].replace(chr(10), ' ')}")
        for url in event['sources']:
            lines.append(f'- ต้นทาง: {url}')
        lines.append('')
    return '\n'.join(lines)


def commit_files(root, contents):
    """Stage all outputs, back up originals, and restore them if replacement fails."""
    backup = root / '.backups' / f"catalog-{datetime.now().strftime('%Y%m%d-%H%M%S')}-{uuid4().hex[:8]}"
    backup.mkdir(parents=True)
    before, staged = {}, {}
    try:
        for relative, content in contents.items():
            path = root / relative; path.parent.mkdir(parents=True, exist_ok=True)
            before[relative] = path.read_bytes() if path.exists() else None
            if path.exists():
                copy = backup / relative; copy.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(path, copy)
            with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=path.parent, delete=False) as stage:
                stage.write(content); staged[relative] = Path(stage.name)
        for relative, stage in staged.items():
            stage.replace(root / relative)
    except Exception:
        for relative, content in before.items():
            path = root / relative
            if content is None:
                path.unlink(missing_ok=True)
            else:
                path.write_bytes(content)
        raise
    finally:
        for path in staged.values():
            path.unlink(missing_ok=True)
    return backup


def save_catalog(items, path=ROOT / 'data.js', previous=None, reason='Catalog import', now=None, dry_run=False):
    path = Path(path); root = path.parent
    previous = deepcopy(read_catalog(path) if previous is None else previous)
    validate_catalog(items, previous)
    stamp = now or datetime.now(timezone.utc).isoformat(timespec='seconds')
    # Scrapers may refresh only part of the catalog; absent IDs must survive.
    by_id = {item['id']: deepcopy(item) for item in previous}
    for item in items:
        merged = {**by_id.get(item['id'], {}), **deepcopy(item)}
        old = by_id.get(item['id'])
        if old and not episode_keys(old).issubset(episode_keys(merged)):
            raise ValueError(f"{item['id']}: import would remove episodes; inspect source failure instead of overwriting")
        by_id[item['id']] = merged
    result = list(by_id.values())
    preserve_catalog_metadata(result, previous, now=stamp)
    history_path = root / HISTORY_PATH
    history = json.loads(history_path.read_text()) if history_path.exists() else baseline_history(previous, stamp)
    if history.get('schemaVersion') != 1 or not isinstance(history.get('entries'), list):
        raise ValueError('Unsupported catalog history schema')
    old_by_id = {item['id']: item for item in previous}
    added, updated = [], []
    for item in result:
        old = old_by_id.get(item['id'])
        if old is None:
            added.append(item['id']); history['entries'].append(entry_for(item, 'added', stamp, reason))
        elif item != old:
            updated.append(item['id']); history['entries'].append(entry_for(item, 'updated', stamp, reason, old))
    summary = {'added': added, 'updated': updated, 'total': len(result), 'dryRun': dry_run}
    if dry_run or (not added and not updated and history_path.exists()):
        return summary
    js = '/* WatchMovie catalog — maintained with catalog_manager.py */\nconst WATCH_DATA = ' + json.dumps(result, ensure_ascii=False, indent=2) + ";\n\nif (typeof window !== 'undefined') window.WATCH_DATA = WATCH_DATA;\nif (typeof module !== 'undefined' && module.exports) module.exports = { WATCH_DATA };\n"
    backup = commit_files(root, {HISTORY_PATH: json.dumps(history, ensure_ascii=False, indent=2) + '\n',
        CONTENT_LOG: render_content_log(history), Path(path.name): js})
    summary['backup'] = str(backup)
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    importer = commands.add_parser('import', help='Merge a reviewed JSON array into the catalog')
    importer.add_argument('payload', type=Path); importer.add_argument('--dry-run', action='store_true')
    importer.add_argument('--reason', default='Catalog import')
    baseline = commands.add_parser('baseline', help='Register existing titles without pretending they were just added')
    baseline.add_argument('--date', default=datetime.now(timezone(timedelta(hours=7))).date().isoformat())
    args = parser.parse_args()
    if args.command == 'baseline':
        datetime.fromisoformat(args.date)
        if (ROOT / HISTORY_PATH).exists():
            print('Catalog history already exists; unchanged.'); return
        history = baseline_history(read_catalog(ROOT / 'data.js'), args.date)
        commit_files(ROOT, {HISTORY_PATH: json.dumps(history, ensure_ascii=False, indent=2) + '\n', CONTENT_LOG: render_content_log(history)})
        print(f"Registered {len(history['entries'])} existing titles; no movies added.")
    else:
        print(json.dumps(save_catalog(json.loads(args.payload.read_text()), reason=args.reason, dry_run=args.dry_run), ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
