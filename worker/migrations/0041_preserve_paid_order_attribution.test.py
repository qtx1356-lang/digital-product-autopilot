import sqlite3
import unittest
from pathlib import Path

MIGRATION = Path(__file__).with_name("0041_preserve_paid_order_attribution.sql")


class PaidOrderAttributionMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.execute(
            "CREATE TABLE af_orders (id TEXT PRIMARY KEY, status TEXT NOT NULL, "
            "promotion_queue_id TEXT, attribution_source TEXT, attribution_medium TEXT, "
            "attribution_captured_at TEXT)"
        )
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_paid_or_attributed_orders_cannot_be_deleted(self):
        self.db.execute("INSERT INTO af_orders(id,status) VALUES ('paid-1','paid')")
        self.db.execute(
            "INSERT INTO af_orders(id,status,promotion_queue_id) VALUES ('attributed-1','draft','campaign-1')"
        )
        for order_id in ("paid-1", "attributed-1"):
            with self.subTest(order_id=order_id):
                with self.assertRaisesRegex(sqlite3.IntegrityError, "cannot be deleted"):
                    self.db.execute("DELETE FROM af_orders WHERE id=?", (order_id,))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM af_orders").fetchone()[0], 2)

    def test_campaign_attribution_cannot_be_rewritten(self):
        self.db.execute(
            "INSERT INTO af_orders(id,status,promotion_queue_id,attribution_source,attribution_medium,attribution_captured_at) "
            "VALUES ('order-1','paid','campaign-1','linkedin','social','2026-12-31T00:00:00.000Z')"
        )
        statements = [
            "UPDATE af_orders SET promotion_queue_id='campaign-2' WHERE id='order-1'",
            "UPDATE af_orders SET attribution_source='reddit' WHERE id='order-1'",
            "UPDATE af_orders SET attribution_medium='community' WHERE id='order-1'",
            "UPDATE af_orders SET attribution_captured_at='2027-01-01T00:00:00.000Z' WHERE id='order-1'",
        ]
        for statement in statements:
            with self.subTest(statement=statement):
                with self.assertRaisesRegex(sqlite3.IntegrityError, "attribution is immutable"):
                    self.db.execute(statement)
        self.assertEqual(
            self.db.execute(
                "SELECT promotion_queue_id,attribution_source,attribution_medium FROM af_orders WHERE id='order-1'"
            ).fetchone(),
            ("campaign-1", "linkedin", "social"),
        )

    def test_unpaid_unattributed_orders_remain_deletable(self):
        self.db.execute("INSERT INTO af_orders(id,status) VALUES ('draft-1','draft')")
        self.db.execute("DELETE FROM af_orders WHERE id='draft-1'")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM af_orders").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
