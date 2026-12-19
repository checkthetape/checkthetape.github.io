-- News card approved by the owner on Dec 18, 2026 (from the scheduled news check).
-- Headline, outlet, date and link only; no article text.
-- id is an identity column, so it is left to the database.
-- Safe to run twice: a link already in the table is skipped.

insert into public.news (season, team_key, headline, outlet, published_on, url)
select '2026-27', 'lewiston-coop', v.headline, v.outlet, v.published_on, v.url
from (values
  ('Winslow girls hockey co-op gets back on track against Lewiston co-op', 'Sun Journal', date '2026-12-16',
   'https://www.sunjournal.com/2026/12/16/winslow-girls-hockey-co-op-gets-back-on-track-against-lewiston-co-op/')
) as v(headline, outlet, published_on, url)
where not exists (select 1 from public.news n where n.url = v.url);
