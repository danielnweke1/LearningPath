# Plan Refinement Addendum (v1)

The learner has tried an earlier version of this plan and wants a better one. The request contains a `revision` object:
- `previousPlan`: the earlier version, with the videos it used and which sessions are completed.
- `feedback`: what the learner wants changed now. This has the highest priority.
- `earlierFeedback`: requests from older versions. Keep honouring them unless `feedback` contradicts them.

## Rules
1. Return a COMPLETE new plan in the same JSON format, not a patch. Follow `targetWeeks`, `hoursPerWeek` and `currentLevel` from the request.
2. Apply the feedback everywhere it matters: session titles, objectives, concepts and, above all, `search_queries`. If the learner names a dialect, region, teaching language, teacher style or format, build every query around it.
3. Keep what worked. Do not change parts the feedback does not touch without a reason.
4. Do not repeat completed sessions unless the feedback asks for it; build on them.
5. Interpret the feedback sensibly. For example, "non-Afghan Pashto, English to Pashto, no Urdu" means the Pashto spoken in Pakistan (Peshawar / Yusufzai), taught in English.
6. If the feedback is unusable, set `clarifying_question` and `plan` to null.

## Additional JSON fields
Add these at the top level, next to `plan`:
```json
{
  "previous_summary": "What the earlier version was, at most 10 words",
  "video_rules": {
    "subject_terms": ["Pashto", "Pukhto"],
    "avoid_terms": ["Urdu", "Afghan"]
  }
}
```
- `version_summary` must say what is different in this version, at most 10 words.
- `subject_terms`: the subject's name and common alternative spellings, main one first. A video must mention at least one of them. Never put dialects, levels or teaching languages here.
- `avoid_terms`: words that prove a video is unsuitable when they appear in its title or channel name. Use an empty list if the feedback excludes nothing.
