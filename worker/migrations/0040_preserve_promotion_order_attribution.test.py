import sqlite3
import unittest
from pathlib import Path

MIGRATION = Path(__file__).with_name("0040_preserve_promotion_order_attribution.sql")


class PromotionOrderAttributionMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.execute("CREATE TABLE af_promotion_queue (id TEXT PRIMARY KEY)")
        self.db.execute(
            "CREATE TABLE af_orders (id TEXT PRIMARY KEY, promotion_queue_id TEXT "
            "REFERENCES af_promotion_queue(id) ON DELETE SET NULL)"
        )
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_delete_is_blocked_when_an_order_has_campaign_attribution(self):
        self.db.execute("INSERT INTO af_promotion_queue(id) VALUES ('campaign-1')")
        self.db.execute(
            "INSERT INTO af_orders(id,promotion_queue_id) VALUES ('order-1','campaign-1')"
        )
        with self.assertRaisesRegex(sqlite3.IntegrityError, "attributed orders"):
            self.db.execute("DELETE FROM af_promotion_queue WHERE id='campaign-1'")
        self.assertEqual(
            self.db.execute(
                "SELECT promotion_queue_id FROM af_orders WHERE id='order-1'"
            ).fetchone()[0],
            "campaign-1",
        )

    def test_campaign_id_is_immutable_after_order_attribution(self):
        self.db.execute("INSERT INTO af_promotion_queue(id) VALUES ('campaign-1')")
        self.db.execute(
            "INSERT INTO af_orders(id,promotion_queue_id) VALUES ('order-1','campaign-1')"
        )
        with self.assertRaisesRegex(sqlite3.IntegrityError, "cannot be changed"):
            self.db.execute(
                "UPDATE af_promotion_queue SET id='campaign-2' WHERE id='campaign-1'"
            )
        self.assertIsNotNone(
            self.db.execute(
                "SELECT id FROM af_promotion_queue WHERE id='campaign-1'"
            ).fetchone()
        )

    def test_unattributed_campaigns_can_still_be_edited_and_deleted(self):
        self.db.execute("INSERT INTO af_promotion_queue(id) VALUES ('campaign-1')")
        self.db.execute(
            "UPDATE af_promotion_queue SET id='campaign-2' WHERE id='campaign-1'"
        )
        self.db.execute("DELETE FROM af_promotion_queue WHERE id='campaign-2'")
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM af_promotion_queue").fetchone()[0],
            0,
        )


if __name__ == "__main__":
    unittest.main()
