/**
 * Has someone finished talking, or are they thinking? A fixed pause gets it wrong both ways: it cuts people off in
 * the middle of a thought and makes quick commands feel slow. ADA's recogniser writes punctuation, and a sentence
 * that stops without any, or on "and", "to" or "my", is one that is still coming. Pure.
 */
export interface TurnOptions {
  /** in a talk about something personal, or dictating: people pause longer */
  slow?: boolean;
}

/** Words nobody ends a request on. */
const TRAILING =
  /(?:^|\s)(?:and|but|or|so|because|cause|cuz|then|the|a|an|to|of|for|with|my|your|his|her|our|their|its|is|are|was|were|be|that|which|who|if|when|while|where|as|than|um+|uh+|er+|hmm+|like|about|into|in|on|at|from|by|i|i'm|we|he|she|they|it's|you know|kind of|sort of|i mean|please|can you|could you|would you|und|oder|aber|weil|der|die|das|ein|eine|zu|mit|für|von|ich|wir|mein|meine|ist|ähm?)[.,…]*$/i;
/** Said quickly and always complete. */
const COMPLETE = /^(?:(?:hey |ok |okay )?ada[,.!]?\s+)?(?:stop|yes|no|yeah|yep|nope|okay|ok|cancel|pause|play|next|back|undo|mute|unmute|enter|escape|scroll (?:up|down)|next (?:tab|song|page|window)|previous (?:tab|song|page)|close (?:it|this|tab|window|the tab|the window)|go back|new tab|louder|quieter|thanks|thank you|never ?mind|not at all|several days|more than half the days|nearly every day)[.!?]*$/i;

/** How long the quiet has to last, in seconds, before what was said counts as finished. */
export function patience(text: string, o: TurnOptions = {}): number {
  const t = text.trim();
  if (!t) return 0.6;
  if (COMPLETE.test(t)) return 0.35;
  if (/(?:\.\.\.|…)$/.test(t) || TRAILING.test(t)) return o.slow ? 2.4 : 1.7;
  if (/[.!?]["')]*$/.test(t)) {
    const words = t.split(/\s+/).length;
    // a full sentence is done; a very short one may be the start of something ("Ada, open.")
    return o.slow ? 1.3 : words <= 2 ? 0.8 : 0.5;
  }
  return o.slow ? 1.8 : 1.0;
}
