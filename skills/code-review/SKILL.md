---
name: code-review
title: Look over some code
description: Read code for real problems before style. Use for code questions and reviews.
category: Computer
triggers: review this code; what is wrong with this code; debug this; explain this code
---

# Look over some code

1. What is it meant to do? Read all of it before saying anything.
2. Look for, in this order: wrong results, crashes on empty or odd input, things left open (files, connections), secrets in the text, input used without checking, slow parts that will matter.
3. For each: the line, an input that breaks it, and the smallest fix.
4. Say what's good and should stay.

For work inside a project, hand it to an installed coding agent with `ask_coding_agent`. Don't rewrite what works.
