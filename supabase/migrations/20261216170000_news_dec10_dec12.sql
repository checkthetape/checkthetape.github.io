-- News cards approved by the owner on Dec 16, 2026 (from the scheduled news check).
-- Headline, outlet, date and link only; no article text.
-- Neither source's own headline is about this team (a basketball roundup and a
-- statewide score list), so the card shows the game line, like the Dec 2 card.
-- Safe to run twice: a link already in the table is skipped.

insert into public.news (id, season, team_key, headline, outlet, published_on, url)
select (select coalesce(max(id), 0) from public.news) + row_number() over (order by v.published_on),
       '2026-27', 'lewiston-coop', v.headline, v.outlet, v.published_on, v.url
from (values
  ('Portland co-op 5, Lewiston co-op 3', 'Central Maine', date '2026-12-10',
   'https://www.centralmaine.com/2026/12/10/high-schools-thursday-lawrence-boys-basketball-fends-off-messalonskee/'),
  ('Blue Devils 11, Greely/Gray-NG 0', '92.9 The Ticket', date '2026-12-13',
   'https://929theticket.com/maine-high-school-score-roundup/')
) as v(headline, outlet, published_on, url)
where not exists (select 1 from public.news n where n.url = v.url);
