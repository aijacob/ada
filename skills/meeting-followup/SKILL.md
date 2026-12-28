---
name: meeting-followup
title: Meeting follow-up
description: Turn meeting notes into decisions, tasks with owners, and a follow-up message. Use after a meeting.
category: Work
triggers: write up the meeting; follow up on the meeting; send the minutes
---

# Meeting follow-up

1. Take the notes from the user, the last meeting notes, or the file they name.
2. Pull out: decisions (what was agreed), tasks (what, who, by when), open questions, and dates.
3. A task without an owner or a date is a question, not a task: ask, once, for the missing ones.

Write a message of at most 150 words: one line of thanks, the decisions, the tasks as "Name: what, by when", the next meeting. Plain words, no "as per our discussion".

Read it to the user and wait for a yes before `send_email`. Put the user's own tasks on their list with `lists` and set reminders for the dated ones.
