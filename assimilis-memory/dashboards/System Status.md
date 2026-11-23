# System Status

Needs the Dataview plugin (already installed in this vault). The tables refresh
as the [[System Mirror]] updates each part's note.

## Failing or degraded

```dataview
TABLE level AS "Level", status AS "Status", health AS "Health", last_seen AS "Last seen", path AS "Where"
FROM #assimilis/system
WHERE health = "failing" OR health = "degraded"
SORT level ASC
```

## Active right now

```dataview
TABLE level AS "Level", health AS "Health", last_seen AS "Last seen"
FROM #assimilis/system
WHERE active = true
SORT last_seen DESC
```

## Every part, by level

```dataview
TABLE kind AS "Kind", status AS "Status", health AS "Health", path AS "Where"
FROM #assimilis/system
WHERE level != null
SORT level ASC, file.name ASC
```
