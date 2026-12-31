---
name: research-brief
description: Research a topic on the web and the knowledge base, then write a short cited brief. Use for "look into", "find out about", "compare" requests.
title: Research brief
category: Research
triggers: look into; research this; find out about; write a brief on
---

# Research brief

1. Restate the question in one line. If it is broad, pick the two or three sub-questions that matter most.
2. Check `search_knowledge` first: the user's own documents beat the web.
3. Run `web_search` for each sub-question. Open the two or three best results with `read_webpage`. Prefer primary sources (the company, the paper, the official docs) over blogs.
4. Note every claim with where it came from.

Write the brief:
- **Answer** in two or three sentences.
- **Key points**: up to five bullets, each with its source in brackets, e.g. [Reuters] or [Q3 report].
- **Open questions**: what you could not confirm.

If the job will take more than a few searches, use `start_loop` and report to the inbox instead of making the user wait.
