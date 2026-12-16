DROP INDEX IF EXISTS articles_one_per_utc_day;
CREATE UNIQUE INDEX IF NOT EXISTS articles_one_per_india_day
ON articles(date(created_at,'+5 hours','+30 minutes'));
