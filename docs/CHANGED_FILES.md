# Changed files

This document used to record per-session `git status` snapshots for review
branches. Those snapshots went stale quickly (they referenced branch names and
base commits from earlier sessions), so they were removed.

The authoritative source for what changed is git itself:

```bash
git log --oneline            # commit history
git show <commit>            # one change set
git diff <base>..HEAD        # everything on this branch since <base>
```

For a map of which files implement which feature, see
[ARCHITECTURE.md](ARCHITECTURE.md) and the "Architecture in one page" section
of the README.
