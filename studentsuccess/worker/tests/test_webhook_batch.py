import glob
import sqlite3
import unittest
import uuid
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "worker" / "migrations"


class WebhookBatchTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            self.db.executescript(migration.read_text(encoding="utf-8"))
        self.db.execute("INSERT INTO tenants (id,name,slug) VALUES ('t1','Test','test')")
        self.db.execute("INSERT INTO tenants (id,name,slug) VALUES ('t2','Other','other')")
        self.db.execute("INSERT INTO learners (id,tenant_id,full_name,email) VALUES ('l1','t1','Learner','learner@example.com')")
        self.db.execute("INSERT INTO learners (id,tenant_id,full_name,email) VALUES ('l2','t2','Other Learner','learner@example.com')")
        self.db.execute("INSERT INTO integrations (id,tenant_id,name,token_hash) VALUES ('i1','t1','Test source','hash')")
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def process(self, event_id, event_type="activity"):
        event_db_id = str(uuid.uuid4())
        statements = [
            ("INSERT OR IGNORE INTO webhook_receipts (integration_id,event_id,tenant_id) VALUES (?,?,?)",
             ("i1", event_id, "t1")),
            ("""INSERT OR IGNORE INTO learner_events
                (id,tenant_id,learner_id,source,source_event_id,event_type,occurred_at,payload_json)
                SELECT ?,?,?,?,?,?,?,? WHERE EXISTS
                (SELECT 1 FROM webhook_receipts WHERE integration_id=? AND event_id=?)""",
             (event_db_id,"t1","l1","webhook:i1",event_id,event_type,"2026-12-15T10:00:00.000Z","{}","i1",event_id)),
            ("""INSERT INTO audit_events
                (id,tenant_id,actor_user_id,action,entity_type,entity_id)
                SELECT ? ,?,NULL,'webhook.event_received','learner_event',? WHERE changes()=1""",
             (str(uuid.uuid4()),"t1",event_db_id)),
        ]
        if event_type == "activity":
            statements.extend([
                ("""UPDATE learners SET last_activity_at=CASE
                    WHEN last_activity_at IS NULL OR last_activity_at<? THEN ? ELSE last_activity_at END,
                    updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=? AND changes()=1""",
                 ("2026-12-15T10:00:00.000Z","2026-12-15T10:00:00.000Z","l1","t1")),
                ("""UPDATE risk_flags SET status='resolved',updated_at=CURRENT_TIMESTAMP
                    WHERE tenant_id=? AND learner_id=? AND flag_type='inactive_learner'
                    AND status='open' AND changes()=1""", ("t1","l1")),
            ])
        else:
            rules = {
                "attendance_missed": ("missed_attendance","medium","Missed attendance"),
                "onboarding_incomplete": ("onboarding_incomplete","low","Onboarding incomplete"),
                "renewal_due": ("renewal_due","medium","Renewal approaching"),
                "payment_overdue": ("payment_overdue","high","Payment overdue"),
            }
            flag_type,severity,reason = rules[event_type]
            statements.append((
                """INSERT INTO risk_flags
                    (id,tenant_id,learner_id,flag_type,severity,reason,source_event_id)
                    SELECT ?,?,?,?,?,?,? WHERE changes()=1 AND NOT EXISTS
                    (SELECT 1 FROM risk_flags WHERE tenant_id=? AND learner_id=?
                     AND flag_type=? AND status='open')""",
                (str(uuid.uuid4()),"t1","l1",flag_type,severity,reason,event_db_id,"t1","l1",flag_type)
            ))
        event_inserted = False
        with self.db:
            for index, (sql, params) in enumerate(statements):
                cursor = self.db.execute(sql, params)
                if index == 1:
                    event_inserted = cursor.rowcount == 1
        return event_inserted

    def test_replay_is_idempotent_and_activity_side_effects_run_once(self):
        self.db.execute(
            "INSERT INTO risk_flags (id,tenant_id,learner_id,flag_type,severity,reason) VALUES ('r1','t1','l1','inactive_learner','medium','No recent activity')"
        )
        self.db.commit()
        self.assertTrue(self.process("evt-12345678"))
        self.assertFalse(self.process("evt-12345678"))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM learner_events").fetchone()[0], 1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM audit_events WHERE action='webhook.event_received'").fetchone()[0], 1)
        self.assertEqual(self.db.execute("SELECT status FROM risk_flags WHERE id='r1'").fetchone()[0], "resolved")
        self.assertIsNotNone(self.db.execute("SELECT last_activity_at FROM learners WHERE id='l1'").fetchone()[0])

    def test_replay_does_not_create_duplicate_open_risk_flags(self):
        self.assertTrue(self.process("evt-12345678", "payment_overdue"))
        self.assertTrue(self.process("evt-87654321", "payment_overdue"))
        self.assertEqual(self.db.execute(
            "SELECT COUNT(*) FROM risk_flags WHERE tenant_id='t1' AND learner_id='l1' AND flag_type='payment_overdue' AND status='open'"
        ).fetchone()[0], 1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM learner_events").fetchone()[0], 2)

    def test_inactivity_flags_use_elapsed_time_and_are_unique(self):
        self.db.execute("INSERT INTO learners (id,tenant_id,full_name,last_activity_at) VALUES ('l3','t1','Ten day learner',datetime('now','-10 days'))")
        self.db.execute("INSERT INTO learners (id,tenant_id,full_name,last_activity_at) VALUES ('l4','t1','Sixteen day learner',datetime('now','-16 days'))")
        self.db.execute("INSERT INTO learners (id,tenant_id,full_name,last_activity_at) VALUES ('l5','t1','Unknown activity learner',NULL)")
        self.db.commit()
        sql = """INSERT OR IGNORE INTO risk_flags
            (id,tenant_id,learner_id,flag_type,severity,reason,source_event_id)
            SELECT lower(hex(randomblob(16))),l.tenant_id,l.id,'inactive_learner',
              CASE WHEN julianday('now')-julianday(l.last_activity_at)>=14 THEN 'high' ELSE 'medium' END,
              'No activity recorded for ' || CAST(MAX(0,CAST(julianday('now')-julianday(l.last_activity_at) AS INTEGER)) AS TEXT) || ' days (7-day threshold); last activity: ' || l.last_activity_at,
              NULL
            FROM learners l
            WHERE l.tenant_id=? AND l.status='active' AND l.last_activity_at IS NOT NULL
              AND datetime(l.last_activity_at)<datetime('now','-7 days')"""
        self.db.execute(sql, ("t1",))
        self.db.execute(sql, ("t1",))
        self.db.commit()
        severity = dict(self.db.execute("SELECT learner_id,severity FROM risk_flags WHERE flag_type='inactive_learner' AND status='open'"))
        self.assertEqual(severity, {"l3":"medium","l4":"high"})
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM risk_flags WHERE flag_type='inactive_learner' AND status='open'").fetchone()[0], 2)

    def test_intervention_outcomes_are_persisted_and_constrained(self):
        self.db.execute("INSERT INTO users (id,email,password_hash,password_salt) VALUES ('u1','owner@example.com','hash','salt')")
        self.db.execute("INSERT INTO memberships (id,tenant_id,user_id,role) VALUES ('m1','t1','u1','owner')")
        self.db.execute("INSERT INTO followup_tasks (id,tenant_id,learner_id,title,assigned_to_user_id) VALUES ('task1','t1','l1','Check in','u1')")
        self.db.execute("""UPDATE followup_tasks SET status='done',completed_at=CURRENT_TIMESTAMP,
            completed_by_user_id='u1',outcome_code='reengaged',outcome_notes='Learner resumed lessons',
            updated_at=CURRENT_TIMESTAMP WHERE id='task1' AND tenant_id='t1'""")
        self.db.commit()
        row = self.db.execute("SELECT status,assigned_to_user_id,completed_by_user_id,outcome_code,outcome_notes FROM followup_tasks WHERE id='task1'").fetchone()
        self.assertEqual(row, ("done","u1","u1","reengaged","Learner resumed lessons"))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE followup_tasks SET outcome_code='made_up' WHERE id='task1'")

    def test_tenant_scoped_learner_lookup_does_not_cross_tenants(self):
        found = self.db.execute(
            "SELECT id FROM learners WHERE lower(email)=lower(?) AND tenant_id=?",
            ("learner@example.com","t1")
        ).fetchone()
        self.assertEqual(found[0], "l1")

    def test_batch_failure_rolls_back_receipt_event_and_audit(self):
        self.db.execute("""CREATE TRIGGER fail_webhook_audit BEFORE INSERT ON audit_events
            WHEN NEW.action='webhook.event_received'
            BEGIN SELECT RAISE(ABORT, 'test failure'); END""")
        self.db.commit()
        with self.assertRaises(sqlite3.IntegrityError):
            self.process("evt-12345678")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM webhook_receipts").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM learner_events").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM audit_events").fetchone()[0], 0)


if __name__ == "__main__":
    unittest.main()
