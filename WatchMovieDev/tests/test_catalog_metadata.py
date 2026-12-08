import unittest
from catalog_metadata import preserve_catalog_metadata, read_catalog


class CatalogMetadataTests(unittest.TestCase):
    def test_refresh_preserves_dates_and_trailer_but_updates_content(self):
        previous = [{'id': 'old', 'addedAt': '2026-10-09T00:00:00Z', 'trailerUrl': 'https://youtu.be/Q7o7jkOlZMA'}]
        result = preserve_catalog_metadata([{'id': 'old', 'title': 'Updated'}, {'id': 'new'}], previous, now='2026-10-13T00:00:00Z')
        self.assertEqual(result[0]['addedAt'], previous[0]['addedAt'])
        self.assertEqual(result[0]['trailerUrl'], previous[0]['trailerUrl'])
        self.assertEqual(result[0]['title'], 'Updated')
        self.assertEqual(result[1]['addedAt'], '2026-10-13T00:00:00Z')
        # A second import cannot make the same title appear new again.
        rerun = preserve_catalog_metadata([{'id': 'old'}, {'id': 'new'}], result, now='2026-11-01T00:00:00Z')
        self.assertEqual(rerun[1]['addedAt'], '2026-10-13T00:00:00Z')

    def test_legacy_and_explicit_metadata_are_retained_without_inventing_dates(self):
        result = preserve_catalog_metadata([{'id': 'legacy'}, {'id': 'undated'}, {'id': 'manual', 'addedAt': '2026-01-01T00:00:00Z'}],
            [{'id': 'legacy', 'catalogedAt': '2026-10-09T00:00:00Z'}, {'id': 'undated'}], now='2026-10-13T00:00:00Z')
        self.assertNotIn('addedAt', result[0])
        self.assertEqual(result[0]['catalogedAt'], '2026-10-09T00:00:00Z')
        self.assertNotIn('addedAt', result[1])
        self.assertEqual(result[2]['addedAt'], '2026-01-01T00:00:00Z')

    def test_current_catalog_has_unique_ids_and_discovery_dates(self):
        items = read_catalog('data.js')
        self.assertEqual(len(items), len({item['id'] for item in items}))
        self.assertTrue(all(item.get('addedAt') or item.get('catalogedAt') for item in items))
        self.assertTrue(any(item.get('trailerUrl') for item in items))
