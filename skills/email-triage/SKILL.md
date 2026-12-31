---
name: email-triage
description: Sort unread email into reply now, read later and ignore, and draft replies. Use when the user asks to go through, clean up or catch up on email.
title: Sort my email
category: Work
triggers: go through my email; clean up my inbox; catch up on email
---

# Email triage

1. `check_email` with unread true.
2. Sort each message:
   - **Reply now**: a person is waiting on the user, or there is a deadline today or tomorrow.
   - **Read later**: useful but not urgent.
   - **Ignore**: newsletters, notifications, promotions.
3. For each "reply now" message, `read_email` it and draft a short reply in the user's voice: two or three sentences, no filler.
4. Put each draft in the inbox with `add_to_inbox` (title: "Reply to <name>: <subject>", body: the draft).

Never send anything yourself during triage. Tell the user how many of each there were and which one matters most.
