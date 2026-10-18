# Coding Agent Rules

These rules apply to all coding tasks unless a project-specific `AGENTS.md` or an explicit user instruction overrides them.

The goal is to keep changes consistent with the existing codebase, easy to review, and proportionate to the task. Prefer practical maintainability over theoretical perfection.

## Related Rules

The following additional rule and workflow files apply to agentic work in this repository:

- `GIT-RULES.md` — Git operations, staging, history protection, and commit-message conventions.

These files are mandatory when applicable and form part of the repository guidance.

## General Principles

* Preserve the existing architecture and coding style unless there is a clear reason to change it.
* Prefer small, focused changes over broad refactors.
* Do not modify unrelated code while implementing a task.
* Avoid introducing new dependencies unless they provide a clear benefit and are justified by the task.
* Do not over-engineer solutions. Implement what is needed now while keeping reasonable future extensibility in mind.
* When several valid approaches exist, prefer the one that is easiest for another developer to understand and maintain.

## File Formatting

* Always use **CRLF** (`\r\n`) line endings for text and source files.
* Preserve the existing file encoding unless there is a specific reason to change it.
* Do not introduce unnecessary whitespace-only changes.
* Avoid reformatting entire files when only a small section needs modification.

## Existing Code Style

* Follow the coding conventions already used in the surrounding code.
* Existing project style takes precedence over generic framework or language style recommendations.
* Pay particular attention to:

  * indentation;
  * naming conventions;
  * curly-brace placement;
  * namespace style;
  * member ordering;
  * expression-bodied versus block-bodied members.

Do not perform style cleanups unrelated to the requested change.

## Curly Braces and Control Flow

Always use curly braces for control-flow statements, even when the body contains only one statement.

Preferred:

```
if (condition)
{
    DoSomething();
}
```

Avoid:

```
if (condition)
    DoSomething();
```

Avoid:

```
if (condition) DoSomething();
```

Apply the same principle to constructs such as:

* `if` / `else`;
* `for`;
* `while`;

Code controlled by a condition should start on a separate line and be enclosed in braces.

Curly-brace placement should otherwise follow the existing style of the project.

## Duplication and Abstraction

When the same or very similar code is repeated, consider extracting the common behavior.

Prefer abstraction when it:

* removes meaningful duplication;
* gives a concept a clear name;
* reduces the chance that multiple implementations drift apart;
* makes future changes easier.

Do not create abstractions merely because two small pieces of code currently look similar.

Avoid:

* unnecessary interfaces;
* unnecessary base classes;
* generic helper frameworks for a single use case;
* excessive indirection;
* abstractions whose purpose is harder to understand than the duplicated code.

A small amount of duplication is preferable to a premature or awkward abstraction.

## Scope of Changes

Implement the smallest coherent change that satisfies the requirement.

Before modifying code, understand:

* the relevant call path;
* existing abstractions;
* similar implementations elsewhere in the project;
* side effects of the proposed change.

When modifying an existing feature, prefer extending the existing mechanism rather than creating a parallel implementation.

Do not silently replace established architecture with a different pattern.

## Comments

Comments should explain **why**, not restate **what** the code does.

Useful comments include:

* protocol requirements;
* non-obvious business rules;
* compatibility constraints;
* workarounds for external-system behavior;
* reasons for unusual implementation decisions.

Avoid comments such as:

```
// Increment counter
counter++;
```

If code requires a long comment merely to explain what it does, first consider whether the code itself can be made clearer.

## Refactoring

Refactoring is appropriate when it directly supports the requested change or substantially reduces the risk of implementing it incorrectly.

Avoid opportunistic large-scale refactors.

If a larger architectural problem is discovered but fixing it is outside the task:

* document or mention it;
* do not automatically rewrite the surrounding system.

## Agent Behavior

Before making changes:

1. Read the relevant documentation, especially `AGENTS.md` when present.
2. Inspect the relevant implementation and its callers.
3. Look for an existing implementation of similar behavior.
4. Understand the project's established conventions before introducing a new pattern.

While making changes:

* keep the modification focused;
* preserve established behavior unless intentionally changing it;
* avoid unrelated formatting;
* reuse existing abstractions when appropriate.

After making changes:

* review the diff for accidental modifications;
* verify CRLF line endings;
* build or otherwise validate the affected code when possible;
* mention any assumptions, limitations, or unresolved issues.

## Priority of Instructions

When rules conflict, use this order of precedence:

1. Explicit instructions given for the current task.
2. Project-specific `AGENTS.md`.
3. This `RULES.md`.
4. Existing conventions visible in the codebase.
