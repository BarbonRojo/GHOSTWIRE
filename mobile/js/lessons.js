/* The Learn section's content. Courses run in the order a new operator needs them.
   Lesson steps: t = text, code = sample, table = [head, rows], bars = [label, 0-100, note], w = interactive widget,
   sql + world = a live query to run and change, q = a check whose FIRST option is right, sort = items to put in buckets.
   Practice tasks use the same shapes as mission challenges. Quiz rows: [question, right, wrong, wrong, wrong, why]. */
{
const t = (h, ...p) => ({ h, p }), q = (q, options, why) => ({ q, options, why });
const sort = (q, buckets, items, why = '') => ({ type: 'sort', q, buckets, items, why });
const run = (h, p, world, sql) => ({ h, p: [p], world, sql });
const sql = (q, world, solution, hints, why = '', tol = 0) => ({ type: 'sql', mode: 'result', q, world, solution, hints, why, tol, xp: 25 });

globalThis.LEARN = { courses: [
{ id: 'sqla', title: 'Read a table', skill: ['sql'], missions: ['sql-1'], goal: ['Pick columns and rows with SELECT and WHERE', 'Count and average with GROUP BY', 'Handle seconds, milliseconds and missing matches'],
  lessons: [
  { id: 'sqla1', title: 'Ask for rows', steps: [
    t('A table is a list of events', 'Every investigation starts the same way: look at the raw rows before you count anything. `SELECT` names the columns you want. `FROM` names the table. `LIMIT` stops the flood.', 'A `*` means every column. Use it to look around, then name only the columns you need.'),
    run('Look first', 'Run this, then change `accounts` to `requests` and run it again.', 'llmapi', 'SELECT * FROM accounts LIMIT 5'),
    t('Keep only what matters', '`WHERE` keeps rows that pass a test. Text goes in single quotes. Join tests with `AND` and `OR`.', '`IN` checks a list, and `LIKE` matches a pattern in which `%` stands for anything.'),
    run('Filter', 'These are API-plan accounts in Germany. Try another country, or drop one of the tests.', 'llmapi', "SELECT account_id, country, plan\nFROM accounts\nWHERE plan = 'api' AND country = 'DE'"),
    q('Which filter finds sites ending in .example that start with mail?', ["WHERE query LIKE 'mail%.example'", "WHERE query = 'mail%.example'", "WHERE query IN 'mail'", "WHERE query LIKE mail%.example"], '= compares exact text. LIKE understands %. The pattern is text, so it needs quotes.') ] },
  { id: 'sqla2', title: 'Count things', steps: [
    t('GROUP BY makes piles', 'Imagine sorting a deck of request cards into one pile per account. `GROUP BY account_id` makes the piles. `COUNT(*)` counts the cards in each.', 'Whatever you SELECT must be either the thing you grouped by or a summary of the pile.'),
    { w: 'group', h: 'See the piles', p: ['Switch to group the same eight requests in different ways.'] },
    run('Busiest topics', '`ORDER BY n DESC` puts the biggest pile first. Change `topic` to `country`.', 'llmapi', 'SELECT topic, COUNT(*) n\nFROM requests\nGROUP BY topic\nORDER BY n DESC'),
    t('Averages turn flags into rates', 'The `refused` column holds 0 or 1. The average of a 0/1 column is a rate: an average of 0.35 means 35% were refused.', 'Rates are fairer than counts. A big customer has more refusals than a small one just by being big.'),
    q('A column holds 1 when a tool was used and 0 when not. What does AVG of it per session tell you?', ['The share of calls in that session that used a tool', 'How many tools exist', 'The average time per tool', 'Nothing, because you cannot average a flag'], 'Eight 1s in ten rows average to 0.8, or 80%.') ] },
  { id: 'sqla3', title: 'Clocks and gaps in the data', steps: [
    t('Check the unit before the maths', 'Computers store time as a count since 1 January 1970, called epoch time. Some tables count seconds and some count milliseconds. Mixing them puts your events tens of thousands of years apart.', 'Ten digits is seconds. Thirteen digits is milliseconds: divide by 1000 first.'),
    run('Make it readable', "`date()` and `datetime()` need `'unixepoch'` and a value in seconds. Remove the `/1000` and see what breaks.", 'llmapi', "SELECT ts_ms,\n  datetime(ts_ms/1000, 'unixepoch') AS utc\nFROM requests LIMIT 5"),
    t('Join two tables', 'Requests know the account ID. Accounts know the plan. `JOIN accounts USING(account_id)` glues them where the ID matches.', 'A plain JOIN drops rows that have no partner. A `LEFT JOIN` keeps every row from the left table and fills the missing side with NULL, which means no value.'),
    run('Find what is missing', 'Keep only the rows with no partner and you have an anti-join. This lists keys whose account was never banned. Add `COUNT(*)` to count them.', 'llmapi', 'SELECT k.key_id, k.account_id\nFROM api_keys k\nLEFT JOIN bans b USING(account_id)\nWHERE b.account_id IS NULL\nLIMIT 5'),
    q('Why do analysts care about anti-joins?', ['The absence of a record is often the finding', 'They run faster than normal joins', 'They remove duplicate rows', 'They convert time zones'], 'A server that never asked for updates, a logon with no badge swipe, an account with no use: all are missing partners.') ] } ],
  practice: [
    sql('How many accounts are on the api plan? Return one number.', 'llmapi', "SELECT COUNT(*) FROM accounts WHERE plan = 'api'", ['Filter with WHERE, then count the rows left.', "WHERE plan = 'api'"]),
    sql('Return the three countries with the most requests: country and count, busiest first.', 'llmapi', 'SELECT country, COUNT(*) n FROM requests GROUP BY country ORDER BY n DESC LIMIT 3', ['One pile per country.', 'ORDER BY the count, DESC, then LIMIT 3.']),
    sql('What is the average number of output tokens for each topic? Return topic and average.', 'llmapi', 'SELECT topic, AVG(out_tok) FROM requests GROUP BY topic', ['The column is out_tok.', 'GROUP BY topic, and use AVG.'], 'Very long answers on one topic can be a sign that someone is harvesting output.', .01),
    sql('On which UTC date (YYYY-MM-DD) did the first request arrive? Return one value.', 'llmapi', "SELECT date(MIN(ts_ms)/1000, 'unixepoch') FROM requests", ['MIN finds the earliest.', 'ts_ms is milliseconds.']),
    sql('How many requests came from accounts on the free plan? Return one number.', 'llmapi', "SELECT COUNT(*) FROM requests JOIN accounts USING(account_id) WHERE plan = 'free'", ['The plan lives in accounts, the requests in requests.', 'JOIN accounts USING(account_id)']),
    sql('How many accounts have never been banned? Return one number.', 'llmapi', 'SELECT COUNT(*) FROM accounts a LEFT JOIN bans b USING(account_id) WHERE b.account_id IS NULL', ['Keep every account, even with no ban.', 'LEFT JOIN bans, then test for IS NULL.']) ],
  cards: ['sq3'], quiz: [
    ['Which clause filters rows before any grouping?', 'WHERE', 'HAVING', 'ORDER BY', 'LIMIT', 'HAVING filters piles, after grouping.'],
    ['1796083200000 is most likely...', 'Epoch milliseconds', 'Epoch seconds', 'A byte count', 'A user ID', 'Thirteen digits means milliseconds.'],
    ['AVG over a column of 0s and 1s gives...', 'A rate', 'A total', 'A median', 'An error', ''],
    ['A plain JOIN between accounts and requests leaves out...', 'Accounts that never sent a request', 'Accounts with many requests', 'Requests with long prompts', 'Nothing', 'No partner, no row. Use LEFT JOIN to keep them.'],
    ['You SELECT account_id, COUNT(*) and forget GROUP BY. What happens in SQLite?', 'You get one row with a misleading account_id', 'One row per account', 'An empty result', 'The table is changed', 'SQLite picks some account_id and counts everything. Other databases refuse the query.'],
    ['The best first query on an unfamiliar table is...', 'SELECT * with a small LIMIT', 'A five-table join', 'SELECT COUNT(DISTINCT *)', 'DELETE of old rows', 'See the shape before you ask a question of it.'],
    ['How do you test for a missing value?', 'IS NULL', '= NULL', "= 'NULL'", '== 0', 'NULL is unknown, so = NULL is never true.'],
    ['The account with the most requests is...', 'Busy, which is not yet suspicious', 'Certainly abusive', 'Always a bot', 'The first to ban', 'Volume is where you start looking and not what you conclude.'] ] },

{ id: 'abuse', title: 'How AI gets misused', skill: ['abuse'], missions: ['abuse-1', 'sql-2', 'sql-3', 'sql-4'], goal: ['Describe uplift by speed, scale and depth', 'Tell resale, theft and account pools apart', 'Separate how autonomous an act is from how harmful it is'],
  lessons: [
  { id: 'abuse1', title: 'Uplift: what did AI change?', steps: [
    t('Ask what was different', 'Criminals used phishing and malware long before AI. So the useful question is never "was AI involved?" It is "how much more harm was possible with it than without it?" That difference is called uplift.'),
    { h: 'Three ways to measure it', bars: [['Speed', 45, 'The same work in less time'], ['Scale', 70, 'More targets, more languages, more accounts'], ['Depth', 95, 'Something they could not do at all before']], p: ['Depth usually matters most to leaders, because it adds new people to the threat.'] },
    sort('Which dimension moves most?', ['Speed', 'Scale', 'Depth'], [['A skilled coder finishes a loader in a day instead of a week', 0], ['A scam crew writes to victims in twelve languages', 1], ['A beginner builds a working exploit', 2], ['One operator runs 400 fake profiles at once', 1]], 'Ask what the person could do yesterday. More of the same is scale. Sooner is speed. New is depth.'),
    t('Say what you cannot see', 'A model provider sees requests and answers. It often cannot see whether the code ran, who was hit, or what the actor did on another provider.', 'So write "the actor sought to build a wiper", not "the actor deployed a wiper", unless you have evidence from outside.') ] },
  { id: 'abuse2', title: 'One key, three stories', steps: [
    t('The same alert, three causes', 'An alert says one API key was used from many countries. It could be a traveller, a stolen key or a reseller. Each needs a different response, so you must tell them apart.'),
    { w: 'keys', h: 'Read the timeline', p: ['Each colour is a different client program. Pick a story.'] },
    t('Look at the client, not the map', 'A country changes when a person boards a plane. A TLS client fingerprint, such as JA4, changes when the software changes. One traveller keeps one fingerprint. A crowd brings dozens.', 'In a theft, the real customer keeps working while a second, different client appears beside them.'),
    q('One key, two clients at the same time. One does the usual office work, the other asks about exploits. What is this?', ['A stolen key: the customer is a victim', 'A reseller: ban the account', 'A traveller: close the alert', 'A university: ignore it'], 'Revoke the key, keep the logs and tell the customer. A ban would punish the victim.') ] },
  { id: 'abuse3', title: 'Pools and distillation', steps: [
    t('Copying a model by asking it', 'Distillation means training one model on the answers of another. It is a normal technique when you have permission. Abuse looks like bulk collection of long answers, often with prompts that ask the model to write out its reasoning.'),
    t('Why there are always more accounts', 'One account would hit its limits and be banned, so operators register many. The set is called an account pool. A careful operator keeps a second pool ready for the day the first is banned.', 'Pools leak shared details: a payment fingerprint, a client fingerprint, a prompt template, a sign-up time.'),
    { h: 'How rare is the link?', bars: [['Same country', 6, 'Thousands share it'], ['Same internet provider', 15, 'Hundreds share it'], ['Same prompt template', 80, 'Rare outside one team'], ['Same payment fingerprint', 95, 'Very rare']], p: ['A link is worth as much as it is rare. Ask how many innocent accounts share it.'] },
    q('Traffic from banned accounts stops. Four hours later new accounts send the same templates. What does the short gap suggest?', ['The second pool was prepared before the ban', 'The bans failed to work', 'The accounts are unrelated', 'The clock is wrong'], 'Nobody registers and warms up a dozen accounts in four hours by luck.') ] },
  { id: 'abuse4', title: 'Agents: fast is not evil', steps: [
    t('Two separate questions', 'How much did the AI do by itself? That is autonomy. How bad is what it did? That is harm. Keep them apart.', 'A coding agent that fixes tests all night is highly autonomous and harmless. One careful chat about a poison can be the opposite.'),
    t('What tempo tells you', 'People pause to read and think. Agents call a tool, read the result and call the next one within a second or two. So short gaps show you that a machine is driving.', 'To judge harm, look at the topic, the target and whether they had permission.'),
    sort('Judge both axes', ['Leave it', 'Look closer', 'Act now'], [['Machine tempo, coding topics, same time every night', 0], ['Machine tempo, credential theft and lateral movement', 2], ['Human pace, exploit questions, year-old security firm', 0], ['Machine tempo, network scanning, no sign of who owns the target', 1]], 'Dual use is normal in security work. When permission is unclear, ask before you ban.') ] } ],
  practice: [
    sort('Reseller, stolen key, or neither?', ['Reseller', 'Stolen key', 'Neither'], [['60 client fingerprints at once on one key', 0], ['Three-year customer, new client appears overnight and runs beside the old one', 1], ['One fingerprint, five countries in ten days', 2], ['14 accounts, one address, a campus network', 2], ['A forum advert offers "shared access" to this key', 0]], 'Count clients, then check for overlap in time.'),
    sort('Which statement does provider telemetry support?', ['Supported', 'Not supported'], [['The account asked for ransomware code', 0], ['The ransomware hit a hospital', 1], ['The accounts share four payment fingerprints', 0], ['The operator lives in a named country', 1], ['Collection resumed four hours after the ban', 0]], 'Telemetry shows what was asked and when. The rest needs other sources.'),
    sql('Which topics have a refusal rate above 5%? Return the topic only.', 'llmapi', 'SELECT topic FROM requests GROUP BY topic HAVING AVG(refused) > 0.05', ['A refusal rate is the average of refused.', 'Filter groups with HAVING.'], 'Safeguards already push back here, so it is a quick place to look for trouble.'),
    { type: 'order', q: 'Order your response to a stolen key.', items: ['Revoke the key', 'Preserve the logs', 'Notify the customer', 'Look for the same thief on other accounts'], why: 'Stop the harm, keep the proof, help the victim, then widen the search.', hints: ['What stops the harm this minute?'], xp: 20 } ],
  cards: ['ab1', 'ab2', 'ab3', 'ab4'], quiz: [
    ['Uplift compares harm with AI to...', 'Harm without AI', 'Harm last year', 'The cost of the model', 'The number of prompts', ''],
    ['A novice ships working malware for the first time. The headline is...', 'Depth', 'Speed', 'Scale', 'Autonomy', 'A new capability in new hands.'],
    ['A traveller and a reseller both show many countries. What separates them?', 'The number of client fingerprints', 'The number of requests', 'The plan', 'The account name', ''],
    ['An account pool is...', 'Many accounts run by one operator', 'A shared office network', 'A bank account', 'A list of bans', ''],
    ['Which is the strongest link between two accounts?', 'The same payment fingerprint', 'The same country', 'The same plan', 'The same browser language', 'Few innocent accounts share it.'],
    ['Very short gaps between tool calls show...', 'That a machine is driving', 'That the user is malicious', 'That the key is stolen', 'That the network is fast', 'Tempo answers "who is driving", not "is it harmful".'],
    ['You see a request for a wiper but no sign of use. You write...', 'The actor sought to develop a wiper', 'The actor deployed a wiper', 'A wiper attack took place', 'Nothing at all', 'Match the verb to your evidence.'] ] },

{ id: 'sqlb', title: 'Find the odd account', skill: ['sql', 'abuse'], missions: ['sql-2', 'sql-3'], goal: ['Count distinct values and filter the piles', 'Break a hard question into named steps', 'Pivot from known bad to unknown'],
  lessons: [
  { id: 'sqlb1', title: 'How many different?', steps: [
    t('COUNT and COUNT DISTINCT', 'A key used 500 times from one laptop is normal. A key used 500 times from 50 laptops is a story. `COUNT(*)` gives 500 both times. `COUNT(DISTINCT x)` counts how many different values there are.'),
    run('Addresses per account', 'Read the top few. Which could be harmless? Swap `ip` for `user_agent`.', 'llmapi', 'SELECT account_id, COUNT(*) calls,\n  COUNT(DISTINCT ip) addresses\nFROM requests\nGROUP BY account_id\nORDER BY addresses DESC LIMIT 8'),
    t('Filter the piles with HAVING', '`WHERE` runs before grouping, so it cannot see a count. `HAVING` runs after grouping and tests the pile.', 'You can join tests: `HAVING COUNT(*) > 100 AND COUNT(DISTINCT ip) = 1` finds heavy users with one address.'),
    q('You want accounts with over 1,000 requests about coding. Where do the tests go?', ["WHERE topic = 'coding', HAVING COUNT(*) > 1000", "HAVING topic = 'coding', WHERE COUNT(*) > 1000", 'Both in WHERE', 'Both in ORDER BY'], 'Test rows in WHERE and piles in HAVING.') ] },
  { id: 'sqlb2', title: 'Name your steps', steps: [
    t('WITH: a query in steps', 'Hard questions are easy questions stacked up. `WITH name AS (...)` runs a step and gives the result a name. The next step uses that name like a table.', 'This is called a common table expression, or CTE. It reads top to bottom, and you can test each step alone.'),
    run('Two steps', 'First count calls per session, then describe the sessions. Change MAX to AVG.', 'llmapi', 'WITH s AS (\n  SELECT session_id, COUNT(*) n\n  FROM requests\n  GROUP BY session_id\n)\nSELECT COUNT(*) sessions, MAX(n) longest\nFROM s'),
    q('What is the main gain from a CTE?', ['Each step has a name and can be checked alone', 'The database is backed up', 'It can change the evidence', 'It hides the query'], 'If the final answer looks wrong, run the first step by itself.') ] },
  { id: 'sqlb3', title: 'Pivot: who else has this?', steps: [
    t('From one to many', 'You know some bad accounts. You want their friends. Find an attribute the bad ones share, then ask who else has it. Analysts call this a pivot.', 'Step one: collect the values from the known-bad set. Step two: find every row with those values. Step three: remove what you already knew.'),
    run('Test the attribute first', 'Before you pivot on something, see how common it is. How many accounts does each internet provider have? Try `payment_fp` in its place.', 'llmapi', 'SELECT signup_isp, COUNT(*) accounts\nFROM accounts\nGROUP BY signup_isp\nORDER BY accounts DESC LIMIT 8'),
    t('Two traps', 'First: shared infrastructure. A campus, an office or a mobile network puts many innocent people behind one address.', 'Second: `NOT IN` with a list that contains a NULL returns nothing at all, with no warning. If a result is oddly empty, check for NULLs.'),
    q('You pivot on a provider used by 38 accounts. Four were bad. What have you learned?', ['Very little: the other 34 may just be customers', 'All 38 are one operator', 'The provider is criminal', 'The bans were wrong'], 'A common attribute makes a weak pivot.') ] } ],
  practice: [
    sql('Which accounts were used from more than three countries? Return account_id and the number of countries.', 'llmapi', 'SELECT account_id, COUNT(DISTINCT country) FROM requests GROUP BY account_id HAVING COUNT(DISTINCT country) > 3', ['Count different countries per account.', 'Use HAVING, because you test the pile.'], 'More than one kind of story sits in this list. The next question is always which.'),
    sql('Which signup_ip was used by more than one account? Return signup_ip and the number of accounts.', 'llmapi', 'SELECT signup_ip, COUNT(*) FROM accounts GROUP BY signup_ip HAVING COUNT(*) > 1', ['The table is accounts.', 'Group by signup_ip and keep piles bigger than 1.'], 'It is a university network. Sharing an address is a question and not a verdict.'),
    sql('How many requests does an account send on average? Count only accounts that sent at least one. Return one number.', 'llmapi', 'WITH n AS (SELECT account_id, COUNT(*) c FROM requests GROUP BY account_id) SELECT AVG(c) FROM n', ['Step one: requests per account.', 'Step two: the average of that count.'], '', .01),
    sql('How many accounts share a payment fingerprint with a banned account but are not banned themselves? Return one number.', 'llmapi', 'SELECT COUNT(*) FROM accounts WHERE payment_fp IN (SELECT payment_fp FROM accounts JOIN bans USING(account_id)) AND account_id NOT IN (SELECT account_id FROM bans)', ['Collect the fingerprints of banned accounts first.', 'Then count accounts with those fingerprints that are NOT IN bans.'], 'Three steps: collect, match, remove the known.') ],
  cards: ['sq2', 'sq4', 'ab1'], quiz: [
    ['COUNT(DISTINCT ip) counts...', 'How many different addresses there are', 'How many rows have an address', 'The most common address', 'Addresses used once', ''],
    ['Why can WHERE not test COUNT(*)?', 'It runs before the groups exist', 'COUNT is not a function', 'WHERE only tests text', 'It can', ''],
    ['A CTE begins with...', 'WITH', 'CASE', 'UNION', 'USING', ''],
    ['Before you pivot on an attribute, first check...', 'How many innocent entities share it', 'How long its name is', 'Whether it is a number', 'Who designed the table', ''],
    ['Fourteen accounts, one address, one campus provider. Best reading?', 'A shared network until something else links them', 'One operator with 14 accounts', 'A stolen key', 'A botnet', ''],
    ['The three steps of a pivot are...', 'Collect values, find matches, remove the known', 'Ban, wait, repeat', 'Guess, test, publish', 'Sort, limit, export', ''],
    ['A NOT IN query returns zero rows and you expected many. Check for...', 'A NULL in the inner list', 'Too many columns', 'A slow disk', 'Upper-case table names', '']] },

{ id: 'sqlc', title: 'Measure tempo', skill: ['sql', 'abuse'], missions: ['sql-4'], goal: ['Compare each row with the one before it', 'Bucket time to find peaks', 'Combine tempo with meaning'],
  lessons: [
  { id: 'sqlc1', title: 'Look at the row before', steps: [
    t('GROUP BY forgets the order', 'Counting piles loses the sequence. To see how fast someone works you need the time since their last action. Window functions look at neighbouring rows and keep every row.'),
    { h: 'What LAG does', table: [['time', 'previous', 'gap'], [['09:00:00', '', ''], ['09:00:02', '09:00:00', '2 s'], ['09:00:03', '09:00:02', '1 s'], ['09:04:10', '09:00:03', '247 s']]], p: ['`LAG(ts)` fetches the value from the row above. The first row has none, so it is NULL.'] },
    t('PARTITION BY draws the fences', '`OVER (PARTITION BY session_id ORDER BY ts_ms)` means: stay inside one session and go in time order. Without the partition you would measure the gap between two strangers.'),
    run('Gaps in one session', 'This is a nightly build job. Look at the gaps. Change the number at the end of the session name, from 0 to 7.', 'llmapi', "SELECT datetime(ts_ms/1000,'unixepoch') t,\n  (ts_ms - LAG(ts_ms) OVER (\n    PARTITION BY session_id ORDER BY ts_ms\n  ))/1000.0 gap_s\nFROM requests\nWHERE session_id = 's_ci0000'\nLIMIT 12"),
    q('You forget PARTITION BY session_id. What goes wrong?', ['Gaps are measured across different sessions', 'The query is refused', 'Every gap is zero', 'Times change to local time'], 'The previous row could belong to anyone.') ] },
  { id: 'sqlc2', title: 'Buckets and peaks', steps: [
    t('Slice time into boxes', 'Divide by the size of the box and drop the remainder. In SQLite, dividing two whole numbers does that for you: `ts_ms/60000` gives the same number for every request in the same minute.', 'Group by that number and you have a count per minute. Take the MAX of those counts and you have the peak.'),
    run('The busiest hours', '3,600,000 milliseconds is one hour. Change it to 60000 for minutes.', 'llmapi', "SELECT datetime((ts_ms/3600000)*3600,'unixepoch') hour,\n  COUNT(*) n\nFROM requests\nGROUP BY ts_ms/3600000\nORDER BY n DESC LIMIT 5"),
    q('How do you count requests in 10-second boxes?', ['GROUP BY ts_ms/10000', 'GROUP BY ts_ms*10', 'GROUP BY ts_ms-10', 'ORDER BY 10'], '10 seconds is 10,000 milliseconds.') ] },
  { id: 'sqlc3', title: 'Tempo plus meaning', steps: [
    t('One signal is a question', 'Fast sessions include your worst customer and your best one. Add a second, independent signal. A test in brackets gives 1 or 0 in SQLite, so its average is a share: `AVG(topic = \'coding\')`.'),
    run('How fast, and about what', 'Every session here is fast. Read the topics before you judge.', 'llmapi', "WITH g AS (\n  SELECT session_id, topic,\n    ts_ms - LAG(ts_ms) OVER (\n      PARTITION BY session_id ORDER BY ts_ms) d\n  FROM requests)\nSELECT session_id, COUNT(*) n,\n  ROUND(AVG(d)/1000,1) gap_s,\n  ROUND(AVG(topic='coding'),2) coding\nFROM g GROUP BY session_id\nHAVING n >= 50 AND AVG(d) < 5000"),
    q('Two signals are only worth more than one when they are...', ['Independent of each other', 'Both numbers', 'From the same column', 'Both very high'], 'Two views of the same fact count once. Tempo and topic are different facts.') ] } ],
  practice: [
    sql("What is the longest gap, in seconds, between two calls in session 's_ci0000'? Return one number.", 'llmapi', "WITH g AS (SELECT ts_ms - LAG(ts_ms) OVER (ORDER BY ts_ms) d FROM requests WHERE session_id = 's_ci0000') SELECT MAX(d)/1000.0 FROM g", ['Use LAG over that one session.', 'Divide by 1000.0, not 1000, to keep the fraction.'], 'Even the longest pause is shorter than a person needs to read a reply.', .01),
    sql('What is the largest number of requests in any single clock hour, across all accounts? Return one number.', 'llmapi', 'SELECT MAX(n) FROM (SELECT COUNT(*) n FROM requests GROUP BY ts_ms/3600000)', ['An hour is 3,600,000 ms.', 'Count per hour in an inner query, then take MAX.']),
    sql('How many sessions have at least 50 calls and an average gap under 5 seconds? Return one number.', 'llmapi', 'WITH g AS (SELECT session_id, ts_ms - LAG(ts_ms) OVER (PARTITION BY session_id ORDER BY ts_ms, req_id) d FROM requests), s AS (SELECT session_id FROM g GROUP BY session_id HAVING COUNT(*) >= 50 AND AVG(d) < 5000) SELECT COUNT(*) FROM s', ['Three steps: gaps, sessions that pass, count.', 'd is in milliseconds, so 5 seconds is 5000.'], 'Most of these are the harmless build job. Tempo found the machines. It did not find the threat.') ],
  cards: ['sq1', 'sq5'], quiz: [
    ['LAG on the first row of a partition returns...', 'NULL', '0', 'The last row', 'An error', ''],
    ['PARTITION BY session_id means...', 'Never look outside the current session', 'Sort by session', 'Delete other sessions', 'One row per session', ''],
    ['Window functions differ from GROUP BY because they...', 'Keep every row', 'Are always faster', 'Only work on text', 'Change the table', ''],
    ['7 / 2 between whole numbers in SQLite gives...', '3', '3.5', '4', 'An error', 'Write 2.0 when you want the fraction.'],
    ['AVG(topic = \'recon\') gives...', 'The share of rows about recon', 'The number of topics', 'The word recon', 'Always 1', ''],
    ['A fast session full of coding at 03:00 every night is most likely...', 'A build job', 'An intrusion', 'A stolen key', 'A person who cannot sleep', ''],
    ['To find the peak minute you group by ts_ms divided by...', '60000', '60', '1000', '3600000', '']] },

{ id: 'detect', title: 'Build a fair detector', skill: ['python', 'abuse'], missions: [], arena: ['Detection Forge', 'arena'], goal: ['Explain precision and recall to a manager', 'See why rare threats drown in false alarms', 'Choose features that still work tomorrow'],
  lessons: [
  { id: 'detect1', title: 'Two ways to be wrong', steps: [
    t('Missed, or falsely accused', 'A detector can miss a bad account or flag a good one. Precision asks: of what I flagged, how much was bad? Recall asks: of all the bad, how much did I flag?', 'Low precision hurts innocent people and tires your analysts. Low recall lets harm continue.'),
    { w: 'pr', h: 'Feel the trade', p: ['Orange is hostile, pale is benign. Everything to the right of the line is flagged. Drag it and watch the two numbers pull against each other.'] },
    t('One number for both', 'F1 combines the two and is only high when both are high. It is handy for comparing detectors.', 'It does not decide what matters. For an automatic ban you want precision. For a list that a person will review, you can accept more false alarms to miss less.'),
    q('A rule bans accounts with no human check. Which number must be very high?', ['Precision', 'Recall', 'Volume', 'The number of features'], 'Each false positive is a customer locked out for nothing.') ] },
  { id: 'detect2', title: 'The base-rate trap', steps: [
    t('99% accurate and mostly wrong', 'Suppose 1 account in 1,000 is hostile and your detector is right 99% of the time on both kinds. Out of 100,000 accounts it catches 99 of the 100 bad ones. It also flags 1% of the 99,900 good ones: 999 people.', 'So about 1 alert in 11 is real. The detector is fine. The threat is rare.'),
    { w: 'base', h: 'Try it', p: ['Each square is one alert out of 100. Orange ones are real. Make the threat rarer, then make the detector better.'] },
    q('The best way to improve alerts on a rare threat is to...', ['Combine independent signals before alerting', 'Raise the alert volume', 'Ignore the good accounts', 'Alert twice'], 'A second independent signal removes most of the innocent accounts that passed the first.') ] },
  { id: 'detect3', title: 'Features that last', steps: [
    t('A feature is a measured behaviour', 'Raw logs are events. A feature is one number for each thing you judge: calls per session, accounts per payment method, share of posts sent by a scheduler.', 'Good features describe what the attacker must do. Poor ones describe today\'s disguise, such as a file name.'),
    t('Test on data you have not seen', 'If you tune a rule until it is perfect on one data set, you may have learned that data set and not the threat. That is overfitting. Always score on fresh data.', 'Put your threshold in the empty space between the groups and not right against the last hostile dot.'),
    sort('Will it still work next month?', ['Lasting', 'Fragile'], [['More than 10 client fingerprints at once on one key', 0], ['Account name contains "test99"', 1], ['20 accounts created within minutes of each other', 0], ['IP address equals one known address', 1], ['Near-identical posts seconds apart', 0]], 'Names and addresses cost nothing to change. Working at scale without leaving a pattern is expensive.'),
    t('Groups are graphs', 'Draw a line between two accounts when they share a rare detail. Follow the lines and you get clusters, which programmers call connected components.', 'One weak line can wrongly glue two clusters together. Leave out shared services, and give each link its own confidence.') ] } ],
  practice: [
    { type: 'tune', q: 'This rule sends accounts to a human queue. Reach at least 95% recall with precision of 60% or more.', seed: 7, p: .6, r: .95, xp: 20, hints: ['Move left until almost no orange dots are left out.'], why: 'People will check each one, so you can afford some false alarms.' },
    { type: 'tune', q: 'This rule bans automatically. Reach 100% precision and keep as much recall as you can, at least 50%.', seed: 12, p: 1, r: .5, xp: 20, hints: ['Stop just right of the last pale dot.'], why: 'You gave up some catches so that nobody innocent is banned. Pair it with a review queue for the rest.' },
    sort('Precision problem or recall problem?', ['Precision', 'Recall'], [['Analysts close 95 of 100 alerts as benign', 0], ['A partner found 30 bad accounts that you never flagged', 1], ['A university class was locked out', 0], ['The rule has not fired since the attackers changed tools', 1]], 'Too many wrong flags is precision. Things you never saw is recall.'),
    { type: 'order', q: 'Order the work of building a detector.', items: ['Describe the behaviour you want to catch', 'Measure it as features on known data', 'Choose thresholds', 'Score on data you have not used', 'Look at who was wrongly flagged', 'Deploy and keep measuring'], xp: 20, hints: ['Behaviour comes before numbers.'], why: '' } ],
  cards: ['py1', 'py2', 'py3', 'py4'], quiz: [
    ['You flag 50 accounts and 40 are bad. Precision?', '80%', '40%', '50%', 'You cannot tell', '40 of the 50 you flagged.'],
    ['There are 80 bad accounts and you flagged 40 of them. Recall?', '50%', '80%', '40%', '100%', '40 of the 80 that exist.'],
    ['Overfitting means...', 'Learning the sample and not the threat', 'Using too little data on purpose', 'Flagging nobody', 'Running out of memory', ''],
    ['A threat is very rare. Most alerts from a good detector will be...', 'False', 'True', 'Duplicates', 'Late', 'The base-rate trap.'],
    ['F1 is high only when...', 'Precision and recall are both high', 'Either one is high', 'Volume is high', 'The threshold is low', ''],
    ['Which feature is hardest for an attacker to change?', 'Behaviour at scale', 'A user name', 'An IP address', 'A file hash', '']] },

{ id: 'trade', title: 'Think like an analyst', skill: ['tradecraft'], missions: ['trade-1'], goal: ['Separate facts, assumptions and judgments', 'Use likelihood and confidence correctly', 'Catch your own biases'],
  lessons: [
  { id: 'trade1', title: 'What kind of sentence is that?', steps: [
    t('Four kinds of statement', 'A fact can be checked in the evidence. An assumption is something you rely on but have not proved. An inference is what the facts suggest. A judgment is your answer to the question, with doubt attached.', 'Trouble starts when one dresses up as another, most often an assumption posing as a fact.'),
    sort('Sort the statements', ['Fact', 'Assumption', 'Judgment'], [['The log shows 140 writes between 02:00 and 03:40', 0], ['The server clocks are correct', 1], ['We assess that one operator controls both pools', 2], ['Both pools used payment fingerprint pay_1a2b', 0], ['The user at the keyboard is the account owner', 1]], 'Assumptions are quiet. Hunt for them by asking what must be true for your conclusion to hold.'),
    t('Key assumptions check', 'Before you publish, list what you are relying on. For each one ask: how do I know, and what happens to my answer if it is wrong?') ] },
  { id: 'trade2', title: 'Likely, and how sure?', steps: [
    t('Two different ideas', 'Likelihood is about the event: how probable is it? Confidence is about you: how good is your evidence?', 'You can have high confidence that a coin has an even chance of landing heads. Good evidence, uncertain event.'),
    { w: 'word', h: 'Words with numbers', p: ['US intelligence analysts use fixed ranges, set out in a standard called ICD 203. Drag to see each word.'] },
    t('Keep them in separate sentences', '"It is likely that one operator runs both pools. We have moderate confidence, because two independent links agree and we have no second source."', 'Put together, "high confidence it is likely" tells the reader nothing clear.'),
    q('You have one weak source saying an attack is almost certain. How do you report it?', ['State the likelihood, and say confidence is low because there is one weak source', 'Say it is almost certain and stop', 'Say high confidence, because the source was sure', 'Leave it out entirely'], 'The source\'s certainty is not your evidence quality.') ] },
  { id: 'trade3', title: 'Your brain is a sensor too', steps: [
    t('Four biases to know', 'Anchoring: the first number or label sticks. Confirmation bias: you look for what agrees with you. Mirror imaging: you assume they think like you. Base-rate neglect: you forget how common the innocent explanation is.', 'You cannot switch them off. You can use habits that catch them.'),
    sort('Name the bias', ['Anchoring', 'Mirror imaging', 'Base rate'], [['"No real attacker would work at weekends"', 1], ['"The ticket said malware, so that is where I started and stayed"', 0], ['"This tool is on the bad host" (it is on every host)', 2], ['"They would never risk using their own name, I would not"', 1]], ''),
    t('Compare explanations side by side', 'Analysis of Competing Hypotheses, or ACH, is a table. Explanations go across the top and evidence down the side. Mark each cell as consistent or inconsistent.', 'The best explanation is the one with the least evidence against it. Evidence that fits every explanation is no help, so drop it.'),
    q('"The accounts use English." Both of your explanations predict that. What is this evidence worth?', ['Nothing for choosing between them', 'It proves the first', 'It proves both', 'It makes a third explanation certain'], 'It is not diagnostic.') ] },
  { id: 'trade4', title: 'Grade it, share it, test it', steps: [
    t('Grade the source and the claim separately', 'The Admiralty system uses a letter for the source, from A (reliable) to E, with F for "cannot be judged". A number grades the information, from 1 (confirmed) to 5, with 6 for "cannot be judged".', 'A trusted source can repeat a rumour: B4. A stranger can hand you something you can check: F1.'),
    { h: 'Traffic Light Protocol', table: [['Label', 'Who may see it'], [['RED', 'Only the people in the room'], ['AMBER+STRICT', 'Your organization only'], ['AMBER', 'Your organization and its clients'], ['GREEN', 'The community, not the public'], ['CLEAR', 'Anyone']]], p: ['TLP tells receivers how far they may pass on what you share.'] },
    t('A hunt hypothesis must be able to fail', 'Name the behaviour, the place, the data source and the time window: "If the backup account is abused, we will see logons from other hosts in the last 14 days."', 'If you find nothing, report what you searched and what you could not see. "No evidence found" is different from "nothing happened".'),
    q('Which hypothesis can fail?', ['If DNS is used to steal data, one host will send many long TXT queries this week', 'Attackers may be in the network', 'Our security could be improved', 'Something odd is going on'], 'It says what you would see, so you can fail to see it.') ] } ],
  practice: [
    sort('Which part does each phrase describe?', ['Likelihood', 'Confidence'], [['"very likely"', 0], ['"two independent sources agree"', 1], ['"roughly even chance"', 0], ['"moderate, since logs are missing"', 1], ['"almost certainly"', 0]], 'Event, or evidence?'),
    { type: 'order', q: 'Put these from least to most probable.', items: ['Almost no chance', 'Very unlikely', 'Unlikely', 'Roughly even chance', 'Likely', 'Very likely', 'Almost certain'], xp: 20, hints: ['Unlikely is 20 to 45%.'], why: '' },
    sort('Can you share it with a partner company?', ['Yes', 'No'], [['TLP:CLEAR', 0], ['TLP:RED from a closed meeting', 1], ['TLP:GREEN, and they are in the community', 0], ['TLP:AMBER+STRICT', 1]], ''),
    { type: 'multi', q: 'Which belong in the write-up of a hunt that found nothing?', options: ['The data and time window you searched', 'The hosts that send no logs', 'A statement that the network is safe', 'What you would check next'], answer: [0, 1, 3], xp: 20, hints: ['One of these claims more than you know.'], why: 'You can report what you saw. You cannot promise safety.' } ],
  cards: ['ic1', 'ic2', 'ic3', 'ad1', 'ad2', 'tl1', 'tl2', 'ac1', 'pi1'], quiz: [
    ['Confidence describes...', 'The quality of your evidence', 'The chance of the event', 'The size of the threat', 'Your seniority', ''],
    ['An assumption is...', 'Something you rely on without proof', 'A checked observation', 'A conclusion', 'A guess you reject', ''],
    ['In ACH the best hypothesis has...', 'The least evidence against it', 'The most evidence for it', 'The best author', 'The fewest words', 'Supporting evidence is cheap, because it often fits every explanation.'],
    ['"I would never do that, so they would not either" is...', 'Mirror imaging', 'Anchoring', 'Base-rate neglect', 'A fact', ''],
    ['A reliable source passes on an unlikely rumour. The grade could be...', 'B5', 'A1', 'F1', 'E1', 'Good source, doubtful information.'],
    ['ICD 203 "likely" covers...', '55 to 80%', '45 to 55%', '80 to 95%', 'Over 95%', '']] },

{ id: 'frame', title: 'Use the frameworks', skill: ['frameworks'], missions: ['map-1'], goal: ['Use the Kill Chain for order and the Diamond for links', 'Map behaviour to a current technique ID', 'Pick a response that costs the attacker'],
  lessons: [
  { id: 'frame1', title: 'Order and links', steps: [
    { h: 'The Kill Chain asks: how far?', table: [['Phase', 'In plain words'], [['Reconnaissance', 'Choose and study the target'], ['Weaponization', 'Build the tool, out of your sight'], ['Delivery', 'Send it'], ['Exploitation', 'Make it run'], ['Installation', 'Make it stay'], ['Command and control', 'Call home'], ['Actions on objectives', 'Do what they came for']]], p: ['Work out the furthest phase they reached. Then ask why you did not see the ones before it.'] },
    t('The Diamond asks: what is connected?', 'Every event has four corners: an adversary, a capability, infrastructure and a victim. Know one corner and you can pivot to the next.', 'The line from adversary to victim is about motive. The line from capability to infrastructure is about technology.'),
    { w: 'diamond', h: 'Pivot round the Diamond', p: ['You know one server address. Pick a corner to see what you can ask next.'] },
    q('You have a malicious domain and want other victims. Which move is that?', ['Infrastructure to victim', 'Victim to adversary', 'Capability to adversary', 'Adversary to capability'], 'Ask who else contacted the domain.') ] },
  { id: 'frame2', title: 'Map behaviour, not tools', steps: [
    t('Tactic, technique, sub-technique', 'In MITRE ATT&CK, a tactic is why they did it, such as persistence. A technique is how, such as creating a system process. A sub-technique is the exact way, such as a systemd service.', 'A sub-technique ID has a dot: T1543 is the technique and T1543.002 the sub-technique.'),
    t('A method that works', 'Write what happened as a verb: "the intruder added a key so they could log in again." Ask why, to get the tactic. Then search the words, read the description, and choose the most precise entry your evidence supports.', 'If you cannot tell which sub-technique it was, map the parent. A vague truth beats a precise mistake.'),
    { h: 'Try a search', find: true, p: ['Search the bundled tables for `scheduled`, `valid accounts` or `prompt`.'] },
    t('ATLAS covers attacks on and with AI', 'MITRE ATLAS uses the same layout for AI systems. Its IDs start with AML. Prompt injection is there, and so is copying a model from its outputs.', 'Direct prompt injection is typed by the user. Indirect injection hides in something the model reads, such as a web page.') ] },
  { id: 'frame3', title: 'IDs go out of date', steps: [
    t('Frameworks change under you', 'ATT&CK version 20 split the Defense Evasion tactic into Stealth and Defense Impairment. Some techniques were given new IDs, and the old ones are marked revoked.', 'An old report can be right about the behaviour and wrong about the number. Check IDs on the day you publish.'),
    { h: 'See a revoked ID', find: true, p: ['Search for `T1562.001`. The table shows what replaced it.'] },
    q('Your 2025 report uses an ID that is now revoked. What do you do?', ['Update it to the replacement and note the framework version', 'Keep it, because it was right then', 'Delete the technique section', 'Invent a new ID'], 'Naming the version lets a reader follow the change.') ] },
  { id: 'frame4', title: 'Make it cost them', steps: [
    { h: 'The Pyramid of Pain', bars: [['Behaviour (TTPs)', 100, 'They must learn a new way to work'], ['Tools', 78, 'They must build or buy again'], ['Network and host traces', 58, 'Annoying to change'], ['Domains', 38, 'A few dollars'], ['IP addresses', 22, 'Minutes'], ['File hashes', 8, 'One changed byte']], p: ['Longer bars hurt the attacker more when you detect them.'] },
    t('Seven courses of action', 'Discover looks back in old data. Detect watches for it from now on. Deny blocks it. Disrupt breaks it in progress. Degrade slows it. Deceive feeds it something false. Destroy is not for most of us.', 'Blocking also blinds you. Sometimes watching for a day teaches more than a block. That choice is called intelligence gain/loss.'),
    sort('Which course of action?', ['Discover', 'Deny', 'Degrade', 'Deceive'], [['Search 90 days of logs for the domain', 0], ['Block the domain at the proxy', 1], ['Limit suspect uploads to a trickle', 2], ['Plant a fake password file', 3]], '') ] } ],
  practice: [
    { type: 'map', q: 'An implant adds a cron job so that it starts again. Give the ATT&CK sub-technique.', accept: ['T1053.003'], hints: ['Search for cron'], why: 'Scheduled Task/Job: Cron.', xp: 20 },
    { type: 'map', q: 'Commands and replies are hidden inside DNS queries. Give the ATT&CK sub-technique for that command channel.', accept: ['T1071.004'], hints: ['Search for dns', 'It is an application layer protocol.'], why: 'Application Layer Protocol: DNS.', xp: 20 },
    { type: 'map', q: 'The user types a prompt that tells the model to ignore its rules. Give the ATLAS sub-technique.', accept: ['AML.T0051.000'], hints: ['Search for direct', 'Prompt injection, typed by the user.'], why: 'LLM Prompt Injection: Direct.', xp: 20 },
    sort('Which corner of the Diamond?', ['Adversary', 'Capability', 'Infrastructure', 'Victim'], [['A leased server in the Netherlands', 2], ['The loader and its exploit', 1], ['The ground station', 3], ['The handle behind the persona', 0], ['A compromised router used as a relay', 2]], ''),
    { type: 'order', q: 'Order these from cheapest to most costly for the attacker to change.', items: ['File hash', 'IP address', 'Domain name', 'Tool', 'Way of working'], hints: ['A hash changes when one byte does.'], why: '', xp: 20 } ],
  cards: ['kc1', 'kc2', 'kc3', 'kc4', 'dm1', 'dm2', 'dm3', 'dm4', 'co1', 'co2', 'co3', 'co4', 'pp1', 'pp2', 'st1', 'st2'], quiz: [
    ['A tactic in ATT&CK answers...', 'Why', 'How', 'Who', 'When', ''],
    ['T1543.002 is a...', 'Sub-technique', 'Tactic', 'Mitigation', 'Group', 'The dot gives it away.'],
    ['You are sure of the technique but not the exact variant. Map...', 'The parent technique', 'The most common variant', 'Every variant', 'Nothing', ''],
    ['IDs that start with AML belong to...', 'ATLAS', 'STIX', 'ICD 203', 'The Kill Chain', ''],
    ['Which model shows relationships best?', 'The Diamond Model', 'The Kill Chain', 'The Pyramid of Pain', 'TLP', ''],
    ['A revoked ID means...', 'It was replaced, so use the new one', 'The behaviour stopped', 'The report was wrong', 'It is classified', '']] },

{ id: 'hunt', title: 'Hunt a network', skill: ['hunt'], missions: ['hunt-1'], arena: ['Dead Reckoning', 'ir'], goal: ['Spot beacons and DNS tunnels', 'Read Modbus well enough to find a rogue command', 'Evict an intruder in the right order'],
  lessons: [
  { id: 'hunt1', title: 'Beacons', steps: [
    t('Malware calls home', 'An implant must ask for orders, so it contacts its server again and again. That repeat contact is a beacon. A little randomness in the timing, called jitter, makes it look less like a machine.'),
    { w: 'beacon', h: 'Add jitter', p: ['Each mark is one connection. Raise the jitter and watch the rhythm fade. The variation number is the spread of the gaps divided by their average.'] },
    t('Regular is not the same as bad', 'The most regular traffic on most networks is harmless: time sync, updates, security agents. Every machine does those.', 'So ask first: how many of our hosts talk to this place? A destination that only one host contacts, hundreds of times, deserves your morning.'),
    run('Connections by destination', 'Read the hosts column first. Then change `ASC` to `DESC`.', 'enclave', 'SELECT dst, dport, COUNT(*) n,\n  COUNT(DISTINCT src) hosts\nFROM conn\nGROUP BY dst, dport\nORDER BY n ASC'),
    q('4,000 connections, perfectly regular, from all 200 hosts to one address. First thought?', ['Probably an agent or service: confirm the owner', 'A 200-host compromise', 'A DNS tunnel', 'Jittered command and control'], 'Fleet-wide and regular is what management software looks like.') ] },
  { id: 'hunt2', title: 'Data out through DNS', steps: [
    t('The door nobody closes', 'Almost every network lets DNS out. A tunnel hides stolen data in the name itself: `4f2a91c0d7...badsite.example`. The attacker owns the domain, so their server receives every query.'),
    t('What gives it away', 'Long random first labels. Many different names under one parent. Lots of TXT queries, which can carry more data back. One host doing nearly all of it.', 'Content networks also use long odd names. Volume, spread and record type separate them.'),
    run('Shape of the queries', 'Compare the average length by type. Then look at some rows with `SELECT * FROM dns LIMIT 20`.', 'enclave', 'SELECT qtype, COUNT(*) n,\n  ROUND(AVG(LENGTH(query)),1) avg_len,\n  COUNT(DISTINCT src) hosts\nFROM dns GROUP BY qtype'),
    q('Which pattern looks most like a DNS tunnel?', ['One host, 600 long unique names under one domain in two hours', 'All hosts asking for the mail server', 'One host asking for a news site', 'Ten hosts asking for one long CDN name'], '') ] },
  { id: 'hunt3', title: 'Machines that move things', steps: [
    t('Operational technology', 'Operational technology, or OT, runs physical equipment: pumps, breakers, antennas. A programmable logic controller, or PLC, does the moving. Operators use a screen called an HMI to command it.', 'In an office, an attack loses data. Here it can move a dish in the middle of a satellite pass, so safety and mission come first.'),
    t('Modbus trusts everyone', 'Modbus is an old, simple protocol. Function 3 reads registers. Functions 5 and 6 write. Classic Modbus has no logon, so the controller obeys anyone who can reach it.', 'That makes your question easy: who writes, and who is supposed to?'),
    { h: 'Function codes', table: [['Code', 'Does', 'Worry?'], [['3', 'Reads registers', 'Rarely'], ['5', 'Writes one coil (on or off)', 'Check who sent it'], ['6', 'Writes one register', 'Check who sent it'], ['16', 'Writes many registers', 'Check who sent it']]], p: ['A write from a host that has never written before, outside a maintenance window, is a lead.'] },
    q('An engineering workstation writes nine times, 13:00 to 14:00, during approved maintenance. Your call?', ['Expected: confirm with the change record', 'Shut the plant down', 'A certain intrusion', 'Ignore all Modbus from now on'], 'Right host, right window, small number.') ] },
  { id: 'hunt4', title: 'Prove the story, then evict', steps: [
    t('Build the timeline from the evidence', 'For each stage find the first time it appears, then sort. The order often corrects your first theory. A logon that comes before the beacon means that the beacon was not the way in.', 'Keep one clock. Convert everything to UTC and note any host with a bad clock.'),
    t('Why it comes back', 'If you delete the payload and it returns, something is putting it back: a service, a scheduled job or another host. Find that first.', 'On Linux, `systemctl stop` ends a service now. `systemctl disable` stops it from starting at boot. You need both. `crontab` holds scheduled jobs.'),
    { type: 'order', q: 'Order the eviction.', items: ['Find what redeploys the payload', 'Stop and disable that persistence', 'Remove the payload', 'Delete the intruder\'s key', 'Verify that it stays clean'], why: 'Payload first is the classic mistake: it is back in a minute, and now they know you are here.' },
    t('Look at your own tools', 'Responders\' machines hold keys to everything, so they are attractive hiding places. Your own workstation is always in scope.') ] } ],
  practice: [
    sql('For each destination on port 443, how many different internal hosts contacted it? Return dst and the number of hosts.', 'enclave', 'SELECT dst, COUNT(DISTINCT src) FROM conn WHERE dport = 443 GROUP BY dst', ['Filter dport first.', 'COUNT(DISTINCT src) per dst.'], 'This is the first question to ask about any suspected beacon.'),
    sql('How long is the longest DNS query name for each record type? Return qtype and the length.', 'enclave', 'SELECT qtype, MAX(LENGTH(query)) FROM dns GROUP BY qtype', ['LENGTH(query) gives the size.', 'MAX, grouped by qtype.']),
    sql('How many read commands (function 3) did each controller receive? Return dst and count.', 'enclave', 'SELECT dst, COUNT(*) FROM modbus WHERE func = 3 GROUP BY dst', ['The table is modbus.', 'WHERE func = 3'], 'Reads are the normal heartbeat of the plant. Know the baseline and a rogue write stands out.'),
    sort('Beacon, tunnel or normal?', ['Beacon', 'Tunnel', 'Normal'], [['One host, one address, every 9 minutes give or take', 0], ['Every host, one address, every 30 minutes exactly', 2], ['One host, long TXT names under one domain', 1], ['One host browsing news at lunch', 2], ['One host, tiny uploads of near-equal size for days', 0]], ''),
    { type: 'multi', q: 'You disabled a hostile service but did not stop it. What is true now?', options: ['It is still running', 'It will not start after a reboot', 'It has been deleted', 'It can still redeploy the payload'], answer: [0, 1, 3], hints: ['Disable is about boot.'], why: 'Stop ends it now. Disable prevents the next start.', xp: 20 } ],
  cards: ['ne1', 'ne2', 'ne3', 'mb1', 'mb2', 'ir1', 'ir2', 'ir3', 'ya1', 'ya2', 'ya3'], quiz: [
    ['Jitter is...', 'Randomness added to beacon timing', 'A slow network', 'A type of DNS record', 'A Modbus code', ''],
    ['The best first question about a possible beacon is...', 'How many of our hosts contact it?', 'Is it regular?', 'Is it in another country?', 'Is it on port 443?', ''],
    ['TXT records suit tunnels because they...', 'Can carry more data back', 'Are encrypted', 'Are never logged', 'Are faster', ''],
    ['Modbus function 6...', 'Writes one register', 'Reads registers', 'Logs a user in', 'Restarts the controller', ''],
    ['In OT response the first concern is...', 'Safety and the mission', 'The file hash', 'The attacker\'s name', 'The press', ''],
    ['A deleted payload returns every minute. You should first...', 'Find what redeploys it', 'Delete it faster', 'Reboot', 'Change the wallpaper', '']] },

{ id: 'crowd', title: 'Spot a fake crowd', skill: ['io'], missions: ['io-1'], goal: ['Judge behaviour and not opinion', 'Rank coordination signals', 'Rate how far an operation spread'],
  lessons: [
  { id: 'crowd1', title: 'Behaviour, not belief', steps: [
    t('What makes it inauthentic', 'Coordinated inauthentic behaviour, or CIB, means accounts work together and hide who controls them. The deception is the point. The opinion is not.', 'People may be loud, wrong or organised and still be real. A campaign that openly asks its members to post is not CIB.'),
    sort('Is it coordinated inauthentic behaviour?', ['Yes', 'No'], [['30 profiles with invented people, run from one office', 0], ['A union asks members to post at noon', 1], ['Fans chant the same slogan after a match', 1], ['One company runs "local residents" pages and hides it', 0], ['A labelled news bot posts every two hours', 1]], 'Ask who controls the account and whether they conceal it.') ] },
  { id: 'crowd2', title: 'Signals of one hand', steps: [
    { h: 'How strong is each signal?', bars: [['Same opinion', 5, 'Means nothing alone'], ['Same hashtag', 15, 'Events do this'], ['Same day created', 70, 'Bought in a batch'], ['Same text within seconds', 85, 'Hard to do by chance'], ['Created together and posting together', 97, 'One operator is the simple explanation']], p: ['Stack independent signals. Text, timing, creation date and tool are four different facts.'] },
    run('Tools and timing', 'Which client sends the posts? Then try `SELECT * FROM posts ORDER BY ts LIMIT 40`.', 'social', 'SELECT client, COUNT(*) posts,\n  COUNT(DISTINCT handle) accounts\nFROM posts GROUP BY client'),
    q('One account shared a link from the network once and asked "is this true?" What is it?', ['A real person who met the content', 'Part of the network', 'The operator', 'A news bot'], 'Contact is not membership. Set a threshold and look at the rest of their life.') ] },
  { id: 'crowd3', title: 'Did it matter?', steps: [
    { h: 'The Breakout Scale', table: [['Category', 'How far it went'], [['1', 'One platform, stays inside its own network'], ['2', 'Breaks out on one platform, or several platforms with no breakout'], ['3', 'Several platforms, with breakout on them'], ['4', 'Picked up by mainstream media'], ['5', 'Spread by a public figure'], ['6', 'Leads to a policy response or a call to violence']]], p: ['It measures spread and not cleverness. A thousand fake accounts talking to each other is still Category 1.'] },
    t('Reporting on influence', 'Say what the accounts did. Say how far it went. Say how sure you are that one hand controls them.', 'Who that hand belongs to is a separate judgment, and it needs separate evidence. "Centrally controlled" is not "run by a government".'),
    q('The network has 400 accounts on one platform. No real user replies. Which category?', ['1', '3', '4', '6'], '') ] } ],
  practice: [
    sql('How many posts contain a hashtag? Return one number.', 'social', "SELECT COUNT(*) FROM posts WHERE text LIKE '%#%'", ["LIKE '%#%' matches a # anywhere."], 'Both the fans and the network use hashtags, so a hashtag alone separates nothing.'),
    sql('Which five accounts posted most? Return handle and number of posts, busiest first, and sort ties by handle.', 'social', 'SELECT handle, COUNT(*) n FROM posts GROUP BY handle ORDER BY n DESC, handle LIMIT 5', ['Group by handle.', 'If two tie, sort by handle.'], 'The top one is an honest, labelled news bot. Volume again.'),
    sort('Evidence of coordination, or shared interest?', ['Coordination', 'Shared interest'], [['20 accounts created within one hour, posting within one minute', 0], ['Old accounts, same team, same evening', 1], ['Identical typos across 15 accounts', 0], ['Neighbours complain about the same road', 1], ['One scheduling tool, two obscure sites, nine days running', 0]], ''),
    { type: 'order', q: 'Order the Breakout Scale from least to most spread.', items: ['One platform, own network only', 'Several platforms, with breakout', 'Mainstream media coverage', 'Shared by a public figure', 'Policy response or call to violence'], hints: ['Media comes before celebrities.'], why: '', xp: 20 } ],
  cards: ['io1', 'io2', 'io3'], quiz: [
    ['CIB is defined by...', 'Coordination and concealed control', 'False claims', 'High volume', 'Politics', ''],
    ['A fan club posts one slogan in one hour from old accounts. Likely...', 'A real crowd', 'A bot network', 'CIB Category 6', 'A stolen account', ''],
    ['Batch creation dates matter because...', 'Bought networks are registered together', 'Old accounts are illegal', 'Platforms delete them', 'They show nationality', ''],
    ['The Breakout Scale measures...', 'Spread', 'Truth', 'Budget', 'Number of bots', ''],
    ['"Centrally controlled" and "state-run" are...', 'Two judgments that need separate evidence', 'The same thing', 'Both facts', 'Both assumptions', ''],
    ['Which pair of signals is independent?', 'Creation time and posting time', 'Hashtag and slogan', 'Two copies of one post', 'Followers and follower count', ''] ] },

{ id: 'dark', title: 'Link the personas', skill: ['darkweb'], missions: ['dark-1'], goal: ['Rank identifiers by how hard they are to share', 'Build a cluster link by link', 'Plan safe and lawful collection'],
  lessons: [
  { id: 'dark1', title: 'What a handle is worth', steps: [
    t('Names are free', 'A forum name can be copied in a second, and well-known sellers attract impostors. You need something that is hard to share: a secret only the owner holds.'),
    { h: 'Strength of a link', bars: [['Similar name', 8, 'Anyone can copy it'], ['Same writing habits', 40, 'A hint, can be faked'], ['Same contact ID', 65, 'Rarely shared'], ['Same payment wallet', 80, 'Money goes to one place'], ['Same PGP key', 95, 'Only the holder can sign with it']], p: ['PGP is an encryption tool. Its key works like a signature stamp that others cannot copy.'] },
    q('A new "official" account uses a known seller\'s name with a new key, a new wallet and a very low price. Likely?', ['An impostor', 'The same seller on holiday', 'A forum moderator', 'A police officer, for certain'], 'The only thing that matches is the thing that is free to copy.') ] },
  { id: 'dark2', title: 'Chains and false friends', steps: [
    t('A links to B, B links to C', 'If A and B share a key, and B and C share a wallet, all three may be one operator. This is a transitive link. The chain is as strong as its weakest step, so state confidence for each link.'),
    t('Shared services lie', 'Forums offer escrow: a wallet that holds the money until the buyer is happy. Every seller there uses the same one. Exchanges, mixers and shipping services do the same.', 'Before you trust an identifier, count who else has it. If half the forum does, it belongs to the forum.'),
    run('Whose wallet is that?', 'Count the sellers behind each escrow wallet. Would you cluster on this?', 'market', "SELECT forum, escrow_wallet,\n  COUNT(DISTINCT handle) sellers\nFROM listings WHERE escrow_wallet <> ''\nGROUP BY forum, escrow_wallet"),
    q('Two handles use one escrow wallet and nothing else matches. What do you say?', ['There is no link: escrow belongs to the forum', 'Same operator, high confidence', 'Same operator, low confidence', 'One works for the other'], '') ] },
  { id: 'dark3', title: 'Collect safely and lawfully', steps: [
    t('Authority first', 'Before you visit a criminal forum, agree in writing who approved it, what you may do and what you may not. Reading, registering, talking and buying are four different things with four different risks.', 'Buying stolen access can be a crime, and it pays the seller.'),
    t('Leave nothing of yourself', 'Use a separate machine on a separate network, and reset it afterwards. Never reuse a name, an address or a photo. Remember that writing style and working hours identify you as well.', 'Log every visit: when, where, what you saw and why you were there. The log protects the case and you.'),
    sort('Good practice?', ['Do', 'Do not'], [['Agree legal limits before the first visit', 0], ['Use your gaming handle, nobody will notice', 1], ['Reset the virtual machine after each session', 0], ['Buy one key to prove that it works', 1], ['Write down why you opened each page', 0]], '') ] } ],
  practice: [
    sql('How many profiles on each forum show a PGP key? Return forum and count.', 'market', "SELECT forum, COUNT(*) FROM users WHERE pgp_fp <> '' GROUP BY forum", ["An empty field is '' here, not NULL.", 'The table is users.'], 'A missing key means that you cannot use this link. It does not mean that there is none.'),
    sql('What is the average price for each item on sale? Return item and average price.', 'market', 'SELECT item, AVG(price_usd) FROM listings GROUP BY item', ['The table is listings.', 'AVG(price_usd), grouped by item.'], 'A price far below the market is one sign of a scam or an impostor.', .01),
    sort('Strong, weak, or no link?', ['Strong', 'Weak', 'None'], [['Same PGP key', 0], ['Same escrow wallet', 2], ['Same odd spelling habit', 1], ['Same personal wallet', 0], ['Both sell VPN accounts', 2]], ''),
    { type: 'multi', q: 'Which must be settled before you register on a forum?', options: ['Written approval', 'What contact is allowed', 'How you will log it', 'Your favourite user name'], answer: [0, 1, 2], hints: ['One is a risk and not a need.'], why: 'Pick a name with no history at all.', xp: 20 } ],
  cards: ['dw1', 'dw2', 'dw3', 'ad1'], quiz: [
    ['The strongest link here is...', 'The same PGP key', 'The same name', 'The same forum', 'The same item for sale', ''],
    ['Escrow wallets link...', 'Nothing about sellers', 'All sellers into one gang', 'Buyers to police', 'Forums to each other', ''],
    ['In a chain A-B-C, overall confidence is limited by...', 'The weakest link', 'The strongest link', 'The average', 'The number of forums', ''],
    ['You find a matching name only. You should...', 'Look for a harder identifier', 'Report one operator', 'Contact the seller', 'Close the case', ''],
    ['Buying a stolen key to test it is...', 'Possibly a crime, and it funds the seller', 'Standard practice', 'Safe with a VPN', 'Required for proof', ''],
    ['The purpose of a collection log is...', 'To show when, where, what and why', 'To store passwords', 'To share memes', 'To hide your visits', '']] },

{ id: 'write', title: 'Write it so they act', skill: ['writing'], missions: ['write-1'], drills: ['bluf-key', 'uplift', 'ach-note'], goal: ['Open with what, so what and now what', 'Show evidence before judgment', 'Write actions someone can finish'],
  lessons: [
  { id: 'write1', title: 'Bottom line up front', steps: [
    t('Your reader has 20 seconds', 'A director reads on a phone between meetings. Give the bottom line up front, or BLUF: what happened, why it matters, what you want done. Method comes later, if at all.'),
    { h: 'Before and after', table: [['Version', 'Text'], [['Before', 'Over the past two weeks the team analysed telemetry relating to anomalous key usage.'], ['After', 'One customer key is being resold to about 58 people. We recommend revoking it today.']]], p: ['The second has an actor, a number and an action. It is also shorter.'] },
    sort('What is missing from each opening?', ['A number', 'An action', 'Nothing'], [['Many accounts were abused. Ban them today.', 0], ['We found 31 linked accounts that are copying the model.', 1], ['31 linked accounts are copying the model. Ban them today and block four payment methods.', 2]], '') ] },
  { id: 'write2', title: 'Evidence, then judgment', steps: [
    t('Show, then tell', 'State the facts, then say what you make of them, and mark the change: "The two pools share four payment fingerprints. We assess that one operator controls both."', 'Words such as assess, judge and likely tell the reader that they have left the facts.'),
    t('Hedge once, with a reason', '"It may possibly be the case that it could be linked" hides behind three hedges. Use one, and say why: "Possibly linked: we have one shared wallet and no second source."', 'Remove words that add drama and not information: sophisticated, advanced, numerous, significant.'),
    q('Which sentence is best?', ['31 accounts used one prompt template. We assess that they are likely run by one operator.', 'A sophisticated actor clearly ran numerous accounts.', 'It is believed that accounts may be related.', 'We have high confidence that it is likely one operator.'], 'Number, fact, then a marked judgment with one estimate.') ] },
  { id: 'write3', title: 'Actions and gaps', steps: [
    t('An action has four parts', 'A verb, an object, an owner and a date: "Block sign-ups with the four listed payment fingerprints; owner Payments; by Friday."', '"Improve monitoring" has no end, so nobody will finish it.'),
    t('Be open about gaps', 'Say what you could not see and what would change your mind. It does not weaken a report. It tells the reader how far to lean on it, and it stops a surprise later.'),
    sort('Actionable?', ['Yes', 'No'], [['Revoke key_1a2b today; owner Trust', 0], ['Enhance the security posture', 1], ['Ask the customer to confirm their client by Tuesday; owner Support', 0], ['Leadership should be aware', 1]], 'Could someone tick it off?') ] },
  { id: 'write4', title: 'The full report', steps: [
    { h: 'Ten sections of a Ghostline case', table: [['Section', 'Its job'], [['Bottom line', 'What, so what, now what'], ['Key findings', 'Facts, then the judgment'], ['Activity and timeline', 'What they did, in order'], ['Attribution', 'Who, and how sure'], ['Impact and uplift', 'What changed because of it'], ['Ruled out', 'Look-alikes you cleared'], ['Recommended actions', 'Verb, object, owner, date'], ['Gaps and limitations', 'What you could not see'], ['Indicators', 'Only what to act on'], ['Techniques', 'Current IDs, with evidence']]], p: ['Write the bottom line last and put it first.'] },
    t('Why "Ruled out" earns trust', 'Naming the innocent look-alikes shows that you checked. It also saves the next analyst from repeating the work.', 'Put cleared IDs there and never under Indicators, because someone may block that list without reading further.'),
    q('A penetration tester looked guilty, then checked out. Where do they go in the report?', ['In Ruled out, with the reason', 'In Indicators, to be safe', 'Nowhere', 'In the bottom line'], '') ] } ],
  practice: [
    sort('Fact or judgment?', ['Fact', 'Judgment'], [['The key was used from 14 countries', 0], ['The accounts are probably run by one person', 1], ['Traffic resumed four hours after the ban', 0], ['The operator had planned for the ban', 1], ['35% of requests were refused', 0]], ''),
    { type: 'order', q: 'Order this opening paragraph.', items: ['One customer key was stolen and used to build exploits.', '240 requests came from a second client over several days.', 'We recommend revoking the key today and calling the customer.', 'We cannot see whether the exploits were used.'], hints: ['What happened comes first. The gap comes last.'], why: 'What, how big, what to do, what we do not know.', xp: 20 },
    { type: 'multi', q: 'Which words should you cut?', options: ['sophisticated', '31 accounts', 'numerous', 'it is believed that', 'on 8 December'], answer: [0, 2, 3], hints: ['Keep what a reader could check.'], why: 'Numbers and dates carry weight. Drama does not.', xp: 20 },
    sort('Which section?', ['Key findings', 'Ruled out', 'Gaps'], [['Two pools share three prompt templates', 0], ['The campus accounts share only an address', 1], ['We hold no logs before 1 December', 2], ['Topic labels may be wrong', 2], ['The build agent is fast but only writes code', 1]], '') ],
  cards: ['wr1', 'wr2', 'wr3'], quiz: [
    ['A BLUF answers...', 'What, so what, now what', 'Who, when, where only', 'How we did it', 'Which tools we used', ''],
    ['Which word marks a judgment?', 'Assess', 'Logged', 'Counted', 'Received', ''],
    ['"Improve monitoring" fails because it has no...', 'Owner, date or finish line', 'Adjective', 'Budget line', 'Technique ID', ''],
    ['A gap you noticed should be...', 'Stated, with what would close it', 'Hidden', 'Put in an email later', 'Blamed on a vendor', ''],
    ['Benign IDs belong in...', 'Ruled out', 'Indicators', 'Techniques', 'The title', ''],
    ['How many hedges does one claim need?', 'One, with a reason', 'Three, to be safe', 'None, ever', 'As many as there are sources', '']] },
],
/* the lesson that explains each mission challenge, in challenge order */
teach: {
  'abuse-1': 'abuse1 abuse1 abuse1 abuse1 abuse4 abuse3 abuse3 abuse1', 'sql-1': 'sqla2 sqla2 sqla2 sqla3 sqla3', 'sql-2': 'sqlb1 sqlb2 sqlb2 abuse2', 'sql-3': 'sqlb3 sqlb2 abuse3 abuse1 frame2',
  'sql-4': 'sqlc1 sqlc3 sqlc2 abuse4', 'hunt-1': 'hunt3 hunt4 hunt1 hunt2 hunt4 frame3', 'io-1': 'crowd2 sqlc2 crowd3 crowd1 crowd3', 'dark-1': 'dark2 dark1 dark2 dark3 trade4 frame2',
  'trade-1': 'trade3 trade3 trade3 trade2 trade2 trade3 trade1 trade4 trade4', 'map-1': 'frame2 frame2 frame2 frame2 frame2 frame3 frame2 frame1 frame1', 'write-1': 'write1 write2 write2 write4 write3 write3' },
badges: { learner: ['First Lesson', 'Finish a lesson'], scholar: ['Quiz Cleared', 'Pass a course quiz'], ace: ['Clean Sheet', 'Score 100% on a course quiz'], graduate: ['Academy Graduate', 'Pass every course quiz'] } };
}
