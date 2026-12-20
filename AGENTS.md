# Agent instructions

## Git

- Commit and push directly to `main`. Do not create feature branches or pull requests unless the request explicitly asks for one.
- Commit and push to `main` automatically, without asking, each time a milestone of work is done: a feature or fix that works end to end, with the type check (`npx tsc -b`), lint and tests passing. Don't wait for the end of the session, and don't push work that's half done or failing.
- Commit only your own changes. Other agents may be working in the same tree at the same time: leave their hunks unstaged, even in files you share, and mention them in your summary.
