---
name: morning-briefing
description: A short spoken start to the day from the calendar, unread email and the inbox. Use when the user says good morning or asks what is on today.
title: Morning briefing
category: Work
triggers: good morning briefing; start my day; what does my day look like
---

# Morning briefing

1. Call `calendar` with range `today`. Note the first event, any clashes and any gap longer than two hours.
2. Call `check_email` with unread true. Pick out at most three messages that look like they need a reply today (from a person, a question, a deadline). Skip newsletters and notifications.
3. If anything needs action later, add it with `add_to_inbox` (one item per thing).

Then speak, in under 80 words:
- the first thing on the calendar and when,
- how many meetings in total, and the free window if there is one,
- the email that matters most, by sender and subject,
- one thing worth doing first.

Do not read lists aloud. Do not repeat email addresses.
