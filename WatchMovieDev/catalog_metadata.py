"""Keep discovery metadata intact when scraping or rebuilding the catalog."""
from datetime import datetime, timezone
from pathlib import Path
import json
import re

METADATA_FIELDS = ('addedAt', 'catalogedAt', 'trailerUrl', 'trailerLabel', 'featured', 'sources', 'sourceVerifiedAt', 'sourceStatus')


def read_catalog(path):
    path = Path(path)
    if not path.exists():
        return []
    source = path.read_text(encoding='utf-8')
    match = re.search(r'const\s+WATCH_DATA\s*=\s*', source)
    if not match:
        raise ValueError(f'Cannot locate WATCH_DATA in {path}')
    data, _ = json.JSONDecoder().raw_decode(source[match.end():])
    if not isinstance(data, list):
        raise ValueError('WATCH_DATA must be an array')
    return data


def preserve_catalog_metadata(items, previous, now=None):
    """Date only new IDs; refreshes never move an old title back to the top."""
    by_id = {item['id']: item for item in previous}
    timestamp = now or datetime.now(timezone.utc).isoformat(timespec='seconds')
    for item in items:
        old = by_id.get(item['id'])
        if old is None:
            item.setdefault('addedAt', timestamp)
        else:
            for field in METADATA_FIELDS:
                if field in old:
                    if field in ('addedAt', 'catalogedAt'):
                        item[field] = old[field]
                    else:
                        item.setdefault(field, old[field])
    return items
