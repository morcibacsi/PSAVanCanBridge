# Git and Commit Messages

The coding agent must **never commit changes or alter Git history**.

The agent may inspect Git history, commits, branches, diffs, and blame information when useful for understanding the codebase, but Git-modifying operations are the responsibility of the developer.

Strict rules:

- Never run `git commit`.
- Never run `git push`.
- Never run `git pull` or perform an automatic merge or rebase.
- Never create, delete, rename, or switch branches unless explicitly requested.
- Never run `git reset`.
- Never run `git revert`.
- Never run `git rebase`.
- Never amend an existing commit.
- Never force-push.
- Never modify tags.
- Never alter Git history in any way.
- Do not discard or overwrite existing uncommitted developer changes.

Read-only Git operations such as `git status`, `git diff`, `git log`, `git show`, and `git blame` may be used when useful for understanding or reviewing the task.

## Git staging

The agent may stage files that it modified as part of the current task when doing so is convenient for the developer.

When staging changes:

- Stage only files that were intentionally modified as part of the current task.
- Never use broad staging commands such as `git add .` or `git add -A`.
- Do not stage unrelated existing changes.
- Do not unstage or otherwise alter files that were already staged by the developer.
- Check `git status` before staging to distinguish existing developer changes from changes made for the current task.
- If a modified file contains both pre-existing developer changes and agent changes, do not stage the whole file unless it is clear that doing so will not accidentally include unrelated work.
- Staging changes does not authorize committing them.

The agent must still **never create commits, push changes, rewrite history, or otherwise perform Git operations that change repository history**.

## Commit message suggestion

After completing a coding task, suggest a commit message for the developer as part of the final summary.

Use the following format:

    Description of the work which was done

Example:

    Fixed message length check when parsing message 0x984

The description should:

- be concise;
- describe the actual change that was made;
- use imperative-style wording where practical;
- avoid vague descriptions such as `Changes`, `Updates`, or `Fixes`;
- reflect the primary purpose of the completed work.

The suggested commit message is only a recommendation for the developer. **Never create the commit automatically.**
