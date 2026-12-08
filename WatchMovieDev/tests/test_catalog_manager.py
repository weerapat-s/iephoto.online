from copy import deepcopy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from catalog_manager import save_catalog, HISTORY_PATH, CONTENT_LOG
from catalog_metadata import read_catalog


def movie(key='test-film'):
    return {'id': key, 'type': 'movie', 'title': key, 'poster': 'assets/posters/test.jpg',
        'backdrop': 'assets/backdrops/test.jpg', 'synopsis': 'Test fixture',
        'seasons': [{'seasonNumber': 1, 'sourceUrl': 'https://example.com/film/',
            'episodes': [{'epNumber': 1, 'title': 'Film', 'mediaUrl': 'https://example.com/film.mp4'}]}]}


class CatalogManagerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name); self.path = self.root / 'data.js'
        self.original = movie('old-film'); self.original['addedAt'] = '2026-10-01T00:00:00Z'
        self.path.write_text('const WATCH_DATA = ' + json.dumps([self.original]) + ';')

    def history(self):
        return json.loads((self.root / HISTORY_PATH).read_text())['entries']

    def test_import_preserves_unrelated_titles_dates_and_records_additions_once(self):
        result = save_catalog([movie()], self.path, now='2026-10-19T00:00:00Z')
        self.assertEqual(result['added'], ['test-film']); self.assertEqual(result['total'], 2)
        self.assertEqual([e['kind'] for e in self.history()], ['baseline', 'added'])
        self.assertEqual(read_catalog(self.path)[0], self.original)
        self.assertEqual(read_catalog(self.path)[1]['addedAt'], '2026-10-19T00:00:00Z')
        before = {p: p.read_bytes() for p in [self.path, self.root/HISTORY_PATH, self.root/CONTENT_LOG]}
        save_catalog([movie()], self.path, now='2026-10-20T00:00:00Z')
        self.assertTrue(all(p.read_bytes() == data for p, data in before.items()))

    def test_episode_update_records_delta_without_making_old_film_new(self):
        updated = deepcopy(self.original)
        updated['seasons'][0]['episodes'].append({'epNumber': 2, 'title': 'Part 2', 'mediaUrl': 'https://example.com/2.mp4'})
        save_catalog([updated], self.path, now='2026-10-19T00:00:00Z')
        event = self.history()[-1]
        self.assertEqual(event['kind'], 'updated'); self.assertEqual(event['addedEpisodes'], 1)
        self.assertEqual(event['addedAt'], self.original['addedAt'])
        self.assertIn('https://example.com/film/', event['sources'])

    def test_import_keeps_browser_and_node_catalog_exports(self):
        save_catalog([movie()], self.path, now='2026-10-20T00:00:00Z')
        import subprocess
        result = subprocess.run(['node', '-e',
            'const {WATCH_DATA}=require(process.argv[1]); console.log(WATCH_DATA.length)',
            str(self.path)], capture_output=True, text=True, check=True)
        self.assertEqual(result.stdout.strip(), '2')
        self.assertIn('window.WATCH_DATA = WATCH_DATA', self.path.read_text())

    def test_dry_run_has_no_side_effects_and_invalid_imports_preserve_files(self):
        original = self.path.read_bytes()
        save_catalog([movie()], self.path, dry_run=True)
        self.assertEqual(self.path.read_bytes(), original); self.assertFalse((self.root/'.backups').exists())
        invalid = movie(); invalid['seasons'] = []
        with self.assertRaises(ValueError): save_catalog([invalid], self.path)
        with self.assertRaises(ValueError): save_catalog([movie(), movie()], self.path)
        self.assertEqual(self.path.read_bytes(), original)

    def test_missing_or_renumbered_episodes_cannot_silently_replace_existing_episodes(self):
        for replacement in [[], [{'epNumber': 2, 'mediaUrl': 'https://example.com/2.mp4'}]]:
            updated = deepcopy(self.original); updated['seasons'][0]['episodes'] = replacement
            with self.assertRaises(ValueError): save_catalog([updated], self.path)
        self.assertEqual(read_catalog(self.path), [self.original])

    def test_failure_at_catalog_commit_restores_history_and_catalog(self):
        save_catalog([self.original], self.path, now='2026-10-19T00:00:00Z')
        paths = [self.path, self.root/HISTORY_PATH, self.root/CONTENT_LOG]
        before = {p: p.read_bytes() for p in paths}
        original_replace = Path.replace
        def fail_data(source, target):
            if Path(target) == self.path: raise OSError('Injected commit failure')
            return original_replace(source, target)
        with patch.object(Path, 'replace', fail_data):
            with self.assertRaises(OSError): save_catalog([movie()], self.path)
        self.assertTrue(all(p.read_bytes() == data for p, data in before.items()))
