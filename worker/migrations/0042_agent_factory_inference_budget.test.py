import sqlite3
import unittest
from pathlib import Path

MIGRATION = Path(__file__).with_name("0042_agent_factory_inference_budget.sql")


class AgentFactoryInferenceBudgetMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(MIGRATION.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def test_reservations_are_counted_per_utc_day(self):
        self.db.executemany(
            "INSERT INTO af_inference_budget_reservations "
            "(reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens) "
            "VALUES (?,?,?,?,?,?,?)",
            [
                ("run-1:1", "run-1", 1, "agent-1", "2026-12-31", 13, 13800),
                ("run-2:1", "run-2", 1, "agent-2", "2026-12-31", 13, 13800),
                ("run-3:1", "run-3", 1, "agent-3", "2027-01-01", 13, 13800),
            ],
        )
        self.assertEqual(
            self.db.execute(
                "SELECT SUM(reserved_calls),SUM(reserved_output_tokens) "
                "FROM af_inference_budget_reservations WHERE budget_day='2026-12-31'"
            ).fetchone(),
            (26, 27600),
        )
        self.assertEqual(
            self.db.execute(
                "SELECT SUM(reserved_calls) FROM af_inference_budget_reservations WHERE budget_day='2027-01-01'"
            ).fetchone()[0],
            13,
        )

    def test_one_build_attempt_cannot_be_reserved_twice(self):
        values = ("run-1:1", "run-1", 1, "agent-1", "2026-12-31", 13, 13800)
        self.db.execute(
            "INSERT INTO af_inference_budget_reservations "
            "(reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens) "
            "VALUES (?,?,?,?,?,?,?)",
            values,
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO af_inference_budget_reservations "
                "(reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens) "
                "VALUES (?,?,?,?,?,?,?)",
                ("run-1:other", "run-1", 1, "agent-1", "2026-12-31", 13, 13800),
            )

    def test_attempts_and_budget_values_must_be_positive_and_bounded(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO af_inference_budget_reservations "
                "(reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens) "
                "VALUES ('bad','run-bad',3,'agent-bad','2026-12-31',13,13800)"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO af_inference_budget_reservations "
                "(reservation_key,build_run_id,attempt_number,agent_id,budget_day,reserved_calls,reserved_output_tokens) "
                "VALUES ('bad2','run-bad2',1,'agent-bad2','2026-12-31',0,13800)"
            )


if __name__ == "__main__":
    unittest.main()
