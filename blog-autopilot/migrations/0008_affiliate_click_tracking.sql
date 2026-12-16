CREATE TABLE IF NOT EXISTS affiliate_clicks(
 id TEXT PRIMARY KEY,
 affiliate_product_id TEXT NOT NULL,
 article_id TEXT,
 referrer_host TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(affiliate_product_id) REFERENCES affiliate_products(id),
 FOREIGN KEY(article_id) REFERENCES articles(id)
);
CREATE INDEX IF NOT EXISTS affiliate_clicks_product_date ON affiliate_clicks(affiliate_product_id,created_at);
CREATE INDEX IF NOT EXISTS affiliate_clicks_article_date ON affiliate_clicks(article_id,created_at);
