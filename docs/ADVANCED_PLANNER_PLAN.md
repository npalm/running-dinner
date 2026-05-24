# Advanced Planner Plan

This document captures the agreed scope for the Advanced Planner.

## Goals

- Generate multiple high-quality schedule candidates instead of replacing the current schedule with one hidden best result.
- Let organizers compare the top 6 options, inspect tables, and explicitly choose which schedule to use.
- Support recurring events by importing old JSON exports and avoiding households that already met, matched by normalized home address.
- Add event-date metadata to schedules so exports and history are tied to the dinner date rather than the generation date.

## Phase 1 Scope

- Full-page Advanced Planner workspace opened from the Schedule page.
- Event date on schedules, editable by the user and included in exports and organizer-facing documents.
- Course-specific table settings:
  - hard minimum table size: 4
  - default target: 6 for every course
  - default max: starter 8, main 6, dessert 8
  - dessert absorbs overflow before starter; main is last.
- Priority presets:
  - Meet new people (default)
  - Respect cooking wishes
  - Avoid difficult mains
  - Balanced
- Generation effort presets:
  - Fast: 50 attempts
  - Balanced: 200 attempts
  - Thorough: 500 attempts
- Candidate browsing:
  - top 6 generated options
  - current schedule shown as an unranked baseline when present
  - read-only table preview
  - score breakdown and warnings
  - explicit confirmation before replacing an existing schedule
- History upload:
  - full app JSON exports only
  - address-based exact normalized matching
  - unmatched old households ignored for scoring
  - uploaded files can be removed from the current planner session
  - historical scoring can be toggled off without removing files
  - latest historical event receives the strongest repeat penalty

## Hard Constraints

- Every current participant appears in one table per course.
- A host can host at most once.
- `canCook=false` participants cannot host.
- Table size must be at least 4.
- Course-specific max table sizes are enforced.
- Invalid candidates are not selectable.

## Soft Priorities

- Minimize repeat household meetings inside the new event.
- Minimize historical household repeats, especially from the latest imported event.
- Respect starter/main/dessert course preferences.
- Avoid assigning main to hosts who explicitly requested starter or dessert.
- Avoid `prefer-not` hosts unless necessary, unless the advanced setting treats `prefer-not` as hard.
- Avoid table size 4 where possible because it reduces meeting opportunities.
- Avoid immediate geographic neighbors at the same table as a low-priority tie-breaker.

## Excluded From Phase 1

- Pinning generated assignments.
- Editing candidates before committing.
- Fuzzy address matching.
- CSV history import.
- Individual person-level history inside a household.
- Manual numeric score weights.
- Custom overflow order.
- Persistent history library.
- Full history analytics.
- Course times and calendar export.
- Web Worker implementation unless browser performance requires it.
