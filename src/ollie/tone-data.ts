/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/* Words for each mood: [how it is described to the brain, valence -2..2, energy 0..2, the words]. */
export const MOODS: Record<string, [string, number, number, RegExp]> = {
  depressed:["low and heavy (possibly depressed)", -2, 0, /\b(depress\w*|hopeless|empty inside|feel empty|numb|pointless|no point|worthless|can'?t get out of bed|don'?t care anymore|nothing matters|give up|giving up|dark place|hate my life|everything is meaningless|so done)\b/],
  sad:["sad", -2, 0, /\b(sad|(?:feel(?:ing)?|felt|been|so|really|pretty|quite|bit|i'm|just) (?:so |really |pretty |a bit |quite |kind of )?(?:down|low|blue|broken)|low mood|(?:down|low) (?:today|lately|again|recently|this week)|get(?:s|ting)? me down|unhappy|miserable|crying|cried|cry|tears|heartbroken|gutted|died|passed away|funeral|hurt|hurting|grief|griev\w*|miss (?:him|her|them|you|home|my \w+)|lost (?:my|him|her)|lonely|alone|left out|disappointed|upset)\b/],
  anxious:["anxious", -1, 2, /\b(anxious|anxiety|nervous|worried|worry|worrying|scared|afraid|fear|panic\w*|on edge|overthink\w*|what if|dread\w*|uneasy|tense|can'?t stop thinking)\b/],
  stressed:["stressed and stretched", -1, 1, /\b(stress\w*|overwhelm\w*|too much|swamped|pressure|deadline|burn(t|ed)? ?out|so busy|can'?t cope|drowning|behind on)\b/],
  angry:["angry or frustrated", -1, 2, /\b(angry|anger|mad|furious|pissed|rage|frustrat\w*|annoy\w*|irritat\w*|fed up|sick of|hate (it|this|that|him|her|them|when)|unfair|so done with)\b/],
  tired:["tired, low energy", -1, 0, /\b(tired|exhausted|sleepy|drained|worn out|no energy|knackered|burnt|fatigued|can'?t sleep|insomnia)\b/],
  confused:["unsure or stuck", -1, 1, /\b(confused|(?:feel|feeling|felt|i'm|so|completely|bit) lost|stuck|unsure|torn|don'?t know what to do|can'?t decide|no idea what)\b/],
  ashamed:["hard on themselves", -2, 0, /\b(ashamed|embarrass\w*|guilty|my fault|(?:i'm|i am|feel|feeling|felt|look|looked) (?:so |really |such |just |like )*(?:an? )?(?:stupid|useless|idiot|failure|pathetic|worthless|disappointment)|failure|not good enough|hate myself)\b/],
  bored:["bored", 0, 0, /\b(bored|boring|nothing to do|meh)\b/],
  calm:["calm and settled", 1, 0, /\b(calm|peaceful|relaxed|chill|content|at peace|settled|cozy|cosy|okay now|better now|lighter)\b/],
  grateful:["grateful", 2, 1, /\b(grateful|thankful|blessed|appreciate)\b/],
  hopeful:["hopeful", 1, 1, /\b(hopeful|optimistic|looking forward|can'?t wait|excited for|getting better|improving)\b/],
  proud:["proud", 2, 2, /\b(proud|nailed it|did it|achieved|accomplished|passed|got the job|promoted|won(?!')|finished)\b/],
  happy:["happy", 2, 1, /\b(happy|glad|good|great|nice|lovely|wonderful|fun|enjoy\w*|smil\w*|laugh\w*|love it)\b/],
  energetic:["excited and energetic", 2, 2, /\b(excited|amazing|awesome|pumped|hyped|can'?t wait|let'?s go|yay|woo+|wohoo+|so good|best day|incredible|thrilled|stoked|buzzing|energetic|energised|energized)\b/]
};
/** Readings from feel.ts: [the mood, how it is described, valence]. */
export const SEEN: Record<string, [string, string, number]> = {
  me:["angry", "frustrated with you", -1], app:["angry", "annoyed because something on the computer isn't working", -1], burst:["angry", "at bursting point", -1],
  sarcasm:["angry", "fed up, and being sarcastic about it", -1], tilt:["angry", "frustrated at a game", -1], stuck:["angry", "frustrated because effort isn't paying off", -1],
  mixed:["confused", "two feelings at once", -1], laststraw:["stressed", "overwhelmed, with a small thing as the last straw", -2], unfair:["angry", "hurt and angry at being treated unfairly", -1],
  numb:["depressed", "numb or flat (low)", -2], onesided:["sad", "lonely and unappreciated", -1], letdown:["ashamed", "hurt, feeling they have disappointed someone", -2], fedup:["angry", "worn out and fed up with people", -1],
  masking:["sad", "saying they're fine when they may be low", -1], warm:["grateful", "touched by something kind", 2], win:["proud", "pleased with themselves", 2]
};
export const ORDER: string[] = ["depressed","ashamed","sad","anxious","angry","stressed","tired","confused","energetic","proud","grateful","hopeful","calm","happy","bored"];
export const NEG = /\b(not|never|no longer|isn'?t|aren'?t|wasn'?t|don'?t|doesn'?t|didn'?t|hardly|barely)\s+(\w+\s+)?$/;
export const INTENS = /\b(so|really|very|super|extremely|incredibly|totally|completely|absolutely|too|honestly)\b/g;
export const EMOJI: [RegExp, string][] = [[/[\u{1F600}-\u{1F606}\u{1F60A}\u{1F60D}\u{1F970}\u{1F929}\u{1F973}\u{1F389}\u{2728}]/u,"energetic"],[/[\u{1F642}\u{263A}\u{1F60C}\u{1F607}]/u,"happy"],
  [/[\u{1F622}\u{1F62D}\u{1F61E}\u{1F614}\u{1F494}\u{1F97A}\u{2639}]/u,"sad"],[/[\u{1F620}\u{1F621}\u{1F92C}\u{1F624}]/u,"angry"],[/[\u{1F630}\u{1F628}\u{1F631}\u{1F62C}\u{1F625}]/u,"anxious"],[/[\u{1F634}\u{1F62A}\u{1F971}]/u,"tired"]];
