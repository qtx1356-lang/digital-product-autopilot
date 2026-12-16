CREATE UNIQUE INDEX IF NOT EXISTS articles_one_per_utc_day ON articles(date(created_at));
