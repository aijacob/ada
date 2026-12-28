/**
 * Body commands the cortex handles instantly, with no model call:
 * "turn your head to the left", "look at me", "Orion, look up".
 */
export interface BodyCommand {
  kind: "look" | "gesture" | "mood";
  value: string;
  ack: string;
}

const LOOK: [RegExp, string, string][] = [
  [/\b(?:turn|look|face|move)\b[^.?!]{0,30}\bleft\b/, "left", "Left."],
  [/\b(?:turn|look|face|move)\b[^.?!]{0,30}\bright\b/, "right", "Right."],
  [/\blook(?:ing)? up\b|\b(?:turn|tilt)\b[^.?!]{0,20}\bup\b/, "up", "Up."],
  [/\blook(?:ing)? down\b|\b(?:turn|tilt)\b[^.?!]{0,20}\bdown\b/, "down", "Down."],
  [/\blook (?:at me|here|straight|forward)\b|\bface me\b|\beyes on me\b/, "user", "I'm looking at you."],
];
const GESTURE: [RegExp, string, string][] = [
  [/\b(?:turn|spin) (?:all the way )?(?:a)?round\b|^(?:please )?(?:spin|twirl)\b|\bdo a (?:spin|twirl|turn)\b/, "spin", "Here I go."],
  [/\b(?:show me your|turn to show your|let me see your) back\b|\bturn your back\b/, "back", "Like this."],
  [/\b(?:show me your |your )?(?:side )?profile\b|\bturn (?:to the side|sideways)\b|\bside view\b/, "profile", "From the side."],
  [/\blean (?:to (?:the|your) )?left\b/, "lean-left", "Like this."],
  [/\blean (?:to (?:the|your) )?right\b/, "lean-right", "Like this."],
  [/\b(?:toss|flip|shake|swish|let down) (?:your |the )?hair\b|\bhair flip\b/, "hair", "There."],
  [/^(?:please )?nod\b|\bnod (?:your head|for me)\b/, "nod", "Like this."],
  [/^(?:please )?shake your head\b/, "shake", "Like this."],
  [/^(?:please )?(?:take a )?bow\b/, "bow", "Thank you."],
  [/^(?:please )?(?:glow|shine|light up)\b/, "glow", "There."],
  [/^(?:please |can you )?(?:do a (?:little )?)?dance(?: for me| with me)?\b/, "dance", "Watch this."],
  [/^(?:please )?wave(?: (?:at|to) (?:me|them|everyone))?\b|^say hi with your hand\b/, "wave", "Hi there!"],
  [/^(?:please )?(?:jump|hop)(?: up)?(?: for me)?$/, "hop", "Whee."],
  [/^(?:please )?(?:cheer|celebrate)(?: for me| with me)?\b/, "cheer", "Woohoo!"],
  [/^(?:please )?(?:have a |do a )?stretch\b/, "stretch", "Ahh, that's better."],
  [/^(?:please )?(?:sit(?: down)?|take a seat|have a (?:seat|rest)|rest a (?:bit|while))$/, "sit", "Gladly."],
  [/^(?:please )?(?:stand(?: up)?|get up)$/, "stand", "I'm up."],
  [/^(?:please )?(?:go to sleep|take a nap|have a nap|sleep now)$/, "nap", "Just resting my eyes."],
  [/^(?:please )?(?:come (?:here|closer|over here)|walk (?:over )?here)$/, "come", "Coming."],
  [/^(?:please )?(?:walk around|go for a (?:walk|stroll)|take a walk)$/, "stroll", "Off I go."],
  [/^(?:please )?(?:blow (?:me )?a kiss)\b/, "kiss", "Mwah."],
  [/^(?:please )?(?:give me a hug|hug me)\b/, "hug", "Come here."],
  [/^(?:please )?(?:pet|stroke|play with) (?:the |your )?cat\b/, "cat", "Come here, you."],
  [/^(?:please )?shrug\b/, "shrug", "Like this."],
  [/^(?:please )?(?:salute)\b/, "salute", "Yes, chief."],
];

export function parseBodyCommand(text: string): BodyCommand | null {
  const t = text.toLowerCase().replace(/^[a-z]+,\s*/, "").trim();
  // Only treat short imperative utterances as commands; "what's on the left?" is a question.
  if (t.length > 70 || /\?$/.test(t) || /^(what|why|how|who|where|is|are|do|does|can you tell)\b/.test(t)) return null;
  for (const [re, value, ack] of LOOK) if (re.test(t)) return { kind: "look", value, ack };
  for (const [re, value, ack] of GESTURE) if (re.test(t)) return { kind: "gesture", value, ack };
  return null;
}
