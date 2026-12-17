---
name: ada-desktop
description: Use ADA (github.com/aijacob/ada) to see and work on the user's real desktop through its MCP server, with ADA's permissions, approvals, countdowns and audit trail. Use when a task needs a desktop app that has no API or CLI.
---

# Working on the desktop through ADA

ADA runs on the user's computer and exposes its eyes and hands over MCP (`ada mcp`). Everything you do goes through the ADA that is running, so the user's own rules apply: tools they have not allowed are refused, risky clicks get a countdown or a question in ADA's window, and every step is logged.

## Setup

```bash
ada mcp --print-config   # prints the snippet for Claude Code, Codex, Cursor or OpenCode
ada doctor               # checks that ADA is running and can control the screen
```

## The loop

1. `ada_status` once: note the mode. In **dry run** or **guide** mode nothing is clicked; explain instead.
2. `ada_observe` to see the screen. Positions in the picture are what `click` uses.
3. One action with `ada_act`, then observe again only if you need to see the result. Each action's result says which window is now in front.
4. Prefer `click_on` with a visible label over clicking by position, and `wait_for_change` over fixed waits.
5. To show the user something instead of doing it, use `ada_act` with `annotate` (circle, box, arrow, note) or `ada_point`.

## Rules

- Never type passwords, card numbers or one-time codes; ADA refuses password boxes anyway.
- Never press buy, pay, order or delete-forever: those always need the user, in ADA's window.
- If a result says "The user said no" or "Stopped", stop and tell the user; do not retry.
- `ada_stop` halts everything at once. The user can also press Esc twice.
