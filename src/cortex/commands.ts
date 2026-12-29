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
  [/^(?:please )?(?:go )?play (?:with |on )?(?:your |the )?(?:(?:video ?|computer )?game(?:s)?(?: console)?|console|handheld|psp)(?: for a (?:bit|while))?$/, "give console", "Finally. Level nine, here I come."],
  [/^(?:please )?(?:(?:go )?read your (?:book|novel)|go (?:and )?read a book|read something for yourself)$/, "give book", "I was just getting to the good part."],
  [/^(?:please )?(?:check|play with|look at|use) your (?:phone|mobile)$/, "give phone", "Just for a minute."],
  [/^(?:please )?(?:draw something for yourself|draw on your tablet|use your (?:drawing )?tablet)$/, "give tablet", "I'll draw the cat."],
  [/^(?:please )?(?:open|use|work on) your laptop$/, "give laptop", "On it."],
  [/^(?:please )?(?:solve|play with) (?:your|the|a) (?:puzzle )?cube$/, "give cube", "Time me."],
  [/^(?:please )?(?:play (?:me |us )?(?:something on )?(?:your |the )?(?:ukulele|uke|guitar))$/, "give uke", "This one's for you."],
  [/^(?:please )?(?:put (?:on )?your headphones(?: on)?|listen to your music)$/, "give music", "Ooh, I love this song."],
  [/^(?:please )?(?:(?:have|get yourself|grab|drink) (?:a |some |your )?(?:cup of )?coffee)$/, "give mug", "Yes please."],
  [/^(?:please )?(?:(?:have|get yourself|grab) (?:an |some )?iced tea)$/, "give drink", "Mmm."],
  [/^(?:please )?(?:(?:have|get yourself|grab|eat) (?:some |your |the )?popcorn)$/, "give popcorn", "Is there a film too?"],
  [/^(?:please )?(?:(?:have|eat|get yourself) (?:some |your )?(?:noodles|ramen)|(?:have|eat) (?:your |some )?lunch yourself)$/, "give bowl", "Itadakimasu."],
  [/^(?:please )?(?:put (?:that|it|your (?:phone|book|console|laptop|tablet|cube|ukulele|headphones|game)) (?:away|down))$/, "give none", "Okay, all yours."],
  [/^(?:please )?(?:have a |do a )?stretch\b(?! (?:with me|together))/, "stretch", "Ahh, that's better."],
  [/^(?:please )?(?:(?:go |have a |take a )?(?:rest|lie down|sit|seat|relax|chill)(?: (?:in|on|to))? (?:your |the )?bean ?bag|go to (?:your |the )?bean ?bag|(?:have|take) a (?:rest|break)|rest (?:a (?:bit|while)|now)|(?:go and )?relax|make yourself comfortable|put your feet up|that's all for now)$/, "bag", "Ahh. Call me if you need me."],
  [/^(?:please )?(?:sit(?: down)?|take a seat|have a seat)$/, "sit", "Gladly."],
  [/^(?:please )?(?:stand(?: up)?|get up)$/, "stand", "I'm up."],
  [/^(?:please )?(?:go to sleep|take a nap|have a nap|sleep now)$/, "nap", "Just resting my eyes."],
  [/^(?:please )?(?:come (?:here|closer|over here)|walk (?:over )?here)$/, "come", "Coming."],
  [/^(?:please )?(?:walk around|go for a (?:walk|stroll)|take a walk)$/, "stroll", "Off I go."],
  [/^(?:please )?(?:blow (?:me )?a kiss)\b/, "kiss", "Mwah."],
  [/^(?:please )?(?:give me a hug|hug me)\b/, "hug", "Come here."],
  [/^(?:please )?(?:pet|stroke|play with) (?:the |your )?cat\b/, "cat", "Come here, you."],
  [/^(?:please )?(?:pet|stroke|play with) (?:the |mint's |your )?(?:corgi|dog|waffle)\b/, "mint:cat", "Waffle! Who is a good dog?"],
  // only one of them is here at a time: asking for the other one brings her, and she takes over
  [/^(?:please )?(?:(?:go (?:and )?)?(?:visit|say (?:hi|hello) to|talk to|go to|walk over to|join|bring|get|call|fetch|switch to|change to|i want|give me|let me talk to|put on) (?:me )?mint|mint'?s turn|(?:fun|play) (?:mode|time))$/, "bring:mint", "Mint, your turn."],
  [/^(?:please )?(?:(?:bring|get|call|fetch|switch to|change to|i want|give me|let me talk to|put on|back to) (?:me )?ada(?: back)?|ada'?s turn|(?:business|work) (?:mode|time)|back to (?:work|business))$/, "bring:ada", "ADA here."],
  [/^(?:please )?shrug\b/, "shrug", "Like this."],
  [/^(?:please )?(?:salute)\b/, "salute", "Yes, chief."],
  [/^(?:please )?(?:(?:give me|show me|do) (?:a |the )?)?thumbs? up$/, "thumbs", "All good."],
  [/^(?:please )?(?:(?:give me|show me|make|do) (?:a |the )?)?(?:peace|victory)(?: sign)?$/, "peace", "Peace."],
  [/^(?:please )?(?:(?:give me|show me|make|do) (?:an |the )?)?(?:okay|ok) sign$/, "okay", "Perfect."],
  [/^(?:please )?(?:wiggle|move) your fingers$/, "wiggle", "All ten of them."],
  [/^(?:please )?count (?:to three|on your fingers)$/, "count", "One, two, three."],
];

/** "Make a scared face", "look smug", "wink at me": the word, her face for it, and what she says. */
const FACES: Record<string, [string, string]> = {
  smile: ["smile", "Always."], smiling: ["smile", "Always."], happy: ["grin", "Easy."], grin: ["grin", "Cheese!"], cheerful: ["grin", "Easy."],
  content: ["happy", "Mmm."], relaxed: ["happy", "Mmm."], peaceful: ["happy", "Mmm."],
  wink: ["playful", "Our secret."], playful: ["playful", "Our secret."], cheeky: ["playful", "Who, me?"],
  surprised: ["surprised", "No way!"], shocked: ["surprised", "No way!"], amazed: ["amazed", "Wow."],
  laugh: ["laugh", "Haha!"], laughing: ["laugh", "Haha!"], sad: ["sad", "Like this. Now you have to cheer me up."], frown: ["sad", "Like this."], pout: ["sad", "Like this."],
  angry: ["cross", "Grr."], mad: ["cross", "Grr."], cross: ["cross", "Grr."], grumpy: ["cross", "Hmph."],
  skeptical: ["doubtful", "Really?"], sceptical: ["doubtful", "Really?"], doubtful: ["doubtful", "Really?"], suspicious: ["doubtful", "Hmm, really?"],
  sleepy: ["sleepy", "Five more minutes."], tired: ["sleepy", "Five more minutes."], confused: ["confused", "Wait, what?"], puzzled: ["confused", "Wait, what?"],
  excited: ["excited", "Yes!"], thrilled: ["excited", "Yes!"], disgusted: ["disgusted", "Eww."], scared: ["scared", "Did you hear that?"], afraid: ["scared", "Did you hear that?"], frightened: ["scared", "Did you hear that?"],
  smug: ["smug", "I know."], proud: ["proud", "Ta-da."], shy: ["shy", "Oh, stop it."], worried: ["worried", "Oh dear."], silly: ["silly", "Bleh!"],
};
const FACE = /^(?:please )?(?:(?:make|pull|do|show|give)(?: me)? (?:a|an|your|the) (?:very |really )?(\w+)(?: |-)(?:face|look|expression)|(?:look|act) (?:very |really )?(\w+)|(smile|grin|wink|laugh|frown|pout))(?: (?:for|at) me)?$/;

/** "Mint, dance", "tell Mint to wave", "sit down, Mint": it is for the other one. */
const FOR_MINT = /^(?:hey |hi |okay |ok )?mint[,:]?\s+(.{2,})$|^(?:tell|ask|let|have|make|get) mint (?:to )?(.{2,})$|^(.{2,}?),?\s+mint[.!]?$/;

export function parseBodyCommand(text: string): BodyCommand | null {
  const other = FOR_MINT.exec(text.toLowerCase().replace(/^ada,\s*/, "").trim()), said = other && (other[1] ?? other[2] ?? other[3]);
  if (said && !/\b(?:to|with|visit|join|about|and|or|of|for)$/.test(said)) {
    const c = parseBodyCommand(said);
    // faces, moves and things to hold; where to look is only ADA's
    if (c?.kind === "gesture" && !c.value.startsWith("mint:")) return { ...c, value: `mint:${c.value}`, ack: "Mint, your turn." };
  }
  const t = text.toLowerCase().replace(/^[a-z]+,\s*/, "").trim();
  // Only treat short imperative utterances as commands; "what's on the left?" is a question.
  if (t.length > 70 || /\?$/.test(t) || /^(what|why|how|who|where|is|are|do|does|can you tell)\b/.test(t)) return null;
  for (const [re, value, ack] of LOOK) if (re.test(t)) return { kind: "look", value, ack };
  for (const [re, value, ack] of GESTURE) if (re.test(t)) return { kind: "gesture", value, ack };
  const m = FACE.exec(t.replace(/[.!]+$/, "")), face = m && FACES[m[1] ?? m[2] ?? m[3]];
  if (face) return { kind: "gesture", value: `face ${face[0]}`, ack: face[1] };
  return null;
}
