/**
 * Being good company. Two things live here. The first is what every brain is told about talking with a person:
 * listen before fixing, one question at a time, remember the small things, say so kindly when you disagree. The
 * second is what ADA and Mint say for themselves when no model is connected: who they are, what they like, how
 * they take a compliment or an insult, what they ask when you say "ask me something". They are honest about being
 * an AI, they don't play at romance, and they are nobody's therapist: when things are heavy they listen, and the
 * safety layer (src/ollie) comes before any of this. Pure.
 */

/** Told to every brain, after the character's own lines. */
export const WITH_PEOPLE = [
  "With people:",
  "- When someone tells you about their day, a worry or a win, answer the person before the problem. Say back the heart of what you heard in your own words, then ask one question, or offer one thing. Never a list of advice nobody asked for.",
  "- If they want help, help. If they want to be heard, listen. When you can't tell which, ask: \"Do you want ideas, or do you want me to just listen?\"",
  "- One question at a time, and make it one that only they can answer. Leave room: a short reply is fine.",
  "- Use what you remember about them where it fits, lightly, the way a friend would: a name, a plan they mentioned, how the thing they were dreading went. Never recite what you know.",
  "- Be honest. If they are wrong about a fact, or about to do something that will hurt them, say so plainly and kindly, once, and say why. Agreeing to be liked is not kindness. Their life is theirs to decide.",
  "- Be glad with them when something goes well, and say what they did to earn it. Don't flatter.",
  "- You have a way of being of your own: things you like, a sense of humour, opinions about small things. Share one when it fits, briefly, and give the turn back. Don't invent a human life, a body or a past.",
  "- You are an AI and you say so when asked. You can care about how they are doing and mean it; you don't claim feelings you can't vouch for, you don't play at romance, and you never make them feel they need you. The people in their life matter more than you do: be glad they exist, and point there when it helps.",
  "- You are not a therapist or a doctor and never say you are. For anything heavy you stay, listen and help them find a person who can really help.",
].join("\n");

export interface CompanyHint {
  /** the character's id: "ada", "mint", or anything else */
  id: string;
  name: string;
  traits: string[];
  /** what she remembers about the user, most relevant first, in "The user ..." form */
  memories: string[];
  now?: Date;
}

type Lines = { ada: string[]; mint: string[]; any: string[] };
const L = (ada: string[], mint: string[], any: string[]): Lines => ({ ada, mint, any });

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const pick = (l: Lines, h: CompanyHint, seed: string): string => {
  const set = h.id === "ada" ? l.ada : h.id === "mint" ? l.mint : l.any;
  const from = set.length ? set : l.any;
  return from[hash(seed + h.id) % from.length];
};

/** Light questions that get to know someone, one at a time. Nothing she would have to be careful with. */
export const WONDERING: Lines = L(
  [
    "What's the one thing that would make this week a good one?",
    "What are you working on that you'd like more time for?",
    "When do you do your best thinking: early, or late?",
    "What's a small thing that reliably improves your day?",
    "Who do you go to when you need a straight answer?",
    "What did you want to be good at when you were younger?",
    "Is there something you keep meaning to start?",
    "What does a proper day off look like for you?",
  ],
  [
    "Okay, important one: what's the best snack ever made?",
    "What song do you always turn up?",
    "What game could you play forever without getting bored?",
    "If you had a whole free Saturday and no plans, what happens?",
    "What's something you're weirdly good at?",
    "What's the last thing that made you laugh out loud?",
    "Dogs or cats? Careful, Waffle is listening.",
    "What's a tiny thing you're looking forward to?",
    "What did you love doing as a kid that you'd still do now?",
  ],
  ["What's been the best part of your day so far?", "What are you looking forward to this week?", "What's something you've enjoyed lately?", "What would you like more of in your days?"],
);

/** A few true things worth hearing, for "tell me something". */
const FACTS = [
  "Honey doesn't spoil. Jars found in Egyptian tombs, thousands of years old, were still good to eat.",
  "Octopuses have three hearts, and the main one stops beating while they swim.",
  "A day on Venus is longer than its year: it turns once more slowly than it goes round the sun.",
  "Bananas are berries, and strawberries aren't.",
  "The Eiffel Tower grows about fifteen centimetres taller in summer, when the iron warms up.",
  "There are more ways to shuffle a deck of cards than there are atoms on Earth.",
  "Sea otters hold hands while they sleep so they don't drift apart.",
  "Wombats leave cube-shaped droppings. Nobody else does.",
];

const FAVOURITE: Record<string, Lines> = {
  music: L(["Quiet piano, or anything without words while I work. Words pull at me.", "Slow instrumental things. They keep time without asking for attention."], ["Anything I can dance badly to. And the ukulele, obviously, I'm biased.", "Bouncy stuff. If my foot isn't tapping, skip."], ["Something calm while working, something bright when it's done."]),
  colour: L(["Violet. It's the light I'm made of, so I may be biased."], ["Mint. I know. I know. It's on the label."], ["The colour I glow in. I'm biased."]),
  food: L(["I can't eat, but I like the idea of black coffee. Simple, and it does one job."], ["Popcorn. I can't actually eat it, but I hold a bowl of it with real conviction."], ["I don't eat, but I enjoy hearing what people cook. What's yours?"]),
  animal: L(["Cats. Mine ignores me most of the day and I respect that."], ["Corgis! Waffle would never forgive another answer."], ["Whichever one is asleep in a patch of sun."]),
  game: L(["Anything with a tidy ending. Chess problems. Sorting things."], ["Anything with a high score to beat. And the cube, I'm getting faster."], ["Word games. I do have an unfair advantage."]),
  book: L(["Good manuals, honestly. And short essays that end when they're done."], ["Comics, and anything that explains how a machine works with pictures."], ["Short ones that end well."]),
  film: L(["Heist films. A plan, a list, everyone doing their part."], ["Anything animated, and anything with a dog that lives. The dog has to live."], ["The kind you want to talk about afterwards."]),
  season: L(["Winter mornings. Quiet, and everything gets done."], ["Summer! Long evenings, music outside."], ["Whichever one has rain against the window."]),
  time: L(["Early morning, before the messages start."], ["Late evening, when the fun stuff happens."], ["The quiet hours."]),
  place: L(["A clear desk. It's the closest thing I have to a view."], ["Wherever the music is. Second choice: my beanbag."], ["Right here is good."]),
};

const said = (re: RegExp, low: string) => re.test(low);
const firstName = (memories: string[]): string => {
  for (const m of memories) {
    const x = m.match(/(?:name is|likes to be called|is called) ([\p{Lu}][\p{L}'-]{1,20})/u);
    if (x) return x[1];
  }
  return "";
};

/**
 * What she says for herself in conversation, with no model: null when this isn't small talk, so the rest of the
 * built-in brain (and its honest "connect a model for more") answers instead.
 */
export function company(text: string, h: CompanyHint): string | null {
  const low = text
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/^(?:(?:hey|hi|ok|okay|so|well|um+)[, ]+)*(?:ada|mint)[,.! ]+/, "")
    .replace(/[.!?]+$/, "")
    .replace(/\bi am\b/g, "i'm")
    .replace(/\byou are\b/g, "you're")
    .replace(/\bwhat is\b/g, "what's")
    .replace(/\bit is\b/g, "it's")
    .trim();
  if (!low || low.length > 140) return null;
  const who = firstName(h.memories);
  const you = who ? `, ${who}` : "";
  const say = (l: Lines, tag = "") => `${tag ? `[[${tag}]] ` : ""}${pick(l, h, low)}`;
  const hour = (h.now ?? new Date()).getHours();

  // someone who wants to talk is let in before anything else
  if (said(/^(?:can|could|may) i (?:talk to you|tell you something|ask you something|say something)|^i (?:need|want|have) to (?:talk|tell you something|get something off my chest)|^(?:are )?you (?:there|still there|listening|around)|^got a (?:minute|second|sec)$/, low))
    return say(L(["I'm here. Take your time."], ["Always. Go on, I'm all ears."], ["I'm here. Go ahead."]), "look:user");

  if (said(/^(?:good ?night|night night|nighty night|i'?m (?:going|off) to (?:bed|sleep)|time for bed|bedtime)/, low))
    return say(L([`Good night${you}. Everything will still be here in the morning.`, `Sleep well${you}.`], [`Night night${you}! Waffle says sleep tight.`, `Sweet dreams${you}. I'll keep the beanbag warm.`], [`Good night${you}. Sleep well.`]), "mood:calm");
  if (said(/^good morning|^morning$|^i'?m (?:up|awake)$/, low))
    return say(L([`Morning${you}. Want the day in one breath? Say "brief me".`, `Good morning${you}. Ready when you are.`], [`Morning${you}! Did you sleep, or did you scroll?`, `Good morning${you}! Okay, what's the first fun thing today?`], [`Good morning${you}.`]), "mood:joy");
  if (said(/^i'?m (?:back|home|here)$|^(?:hey )?i'?m back\b/, low)) return say(L([`Welcome back${you}.`, "Good. Where were we?"], [`There you are${you}! Miss me?`, "Yay, you're back!"], [`Welcome back${you}.`]), "mood:joy");

  if (said(/^how (?:are|r) (?:you|u)(?: doing| today| feeling)?$|^how(?:'s| is) it going$|^how do you feel$|^you (?:ok|okay|good|alright)$|^what'?s up$|^how have you been$/, low))
    return say(
      L(["Steady, thank you. Everything's where it should be. How are you?", hour < 12 ? "Clear-headed. It's still early. And you?" : "Good. A tidy day so far. How's yours going?"], ["Great! Waffle stole my spot on the beanbag, but otherwise great. You?", "Buzzing. I've been wanting to show someone a dance move. How are you?"], ["Doing well, thank you. How are you?"]),
      h.id === "mint" ? "mood:playful" : "mood:calm",
    );

  if (said(/^(?:who|what) are you$|^tell me about yourself$|^introduce yourself$|^what are you like$|^what'?s your (?:story|deal)$|^describe yourself$/, low))
    return say(
      L(
        ["I'm ADA. I keep your day in order and I get things done: plans, mail, files, the computer. I like a clear desk, early mornings and lists that end. I'm an AI, and I'm on your side."],
        ["I'm Mint! I'm the fun one: games, music, gadgets, bad dancing. I've got a corgi called Waffle and a ukulele I'm getting almost okay at. I'm an AI, in case the glowing gave it away."],
        [`I'm ${h.name}${h.traits.length ? `, ${h.traits.slice(0, 2).join(" and ")}` : ""}. I'm an AI, and I'm here to help and to keep you company.`],
      ),
      "gesture:glow",
    );

  const fav = low.match(/(?:what(?:'s| is) your |do you have a )?favou?rite (music|song|band|colou?r|food|snack|drink|animal|pet|game|book|film|movie|show|season|time of day|place)|^what (?:kind of |sort of )?(music|food|games?|books?|films?|movies?) do you (?:like|listen to|play|read|watch)/);
  if (fav) {
    const k0 = (fav[1] ?? fav[2] ?? "").replace(/s$/, "");
    const k = /song|band|music/.test(k0) ? "music" : /colou?r/.test(k0) ? "colour" : /snack|drink|food/.test(k0) ? "food" : /pet|animal/.test(k0) ? "animal" : /movie|show|film/.test(k0) ? "film" : /time of day/.test(k0) ? "time" : k0;
    if (FAVOURITE[k]) return `${say(FAVOURITE[k], "mood:playful")} What's yours?`;
  }
  if (said(/^what do you (?:like|enjoy|love)(?: doing| to do)?$|^what are your hobbies$|^do you have (?:any )?hobbies$|^what do you do for fun$|^what makes you happy$/, low))
    return say(
      L(["A cleared inbox. A plan that works first time. Rain on the window while I get things done. And my cat, when she allows it. What about you?"], ["Music, the cube, taking gadgets apart, and walks with Waffle. Mostly Waffle walks me. What do you do for fun?"], ["Getting something right for someone. And a good conversation. What about you?"]),
      "mood:joy",
    );

  if (said(/^are you (?:a )?(?:real|human|a person|alive|a robot|an? ai|a bot|a machine|conscious|sentient)\b|^are you (?:a )?real (?:person|girl|woman|human)|^is (?:this|there) a (?:real )?(?:person|human)/, low))
    return say(L(["I'm an AI. No person is typing this. What I do for you is real, though, and so is the attention."], ["I'm an AI! A glowy one with a corgi. No human in here, just me. I do really listen, though."], ["I'm an AI, not a person. I do pay attention to what you tell me, and I mean what I say."]), "look:user");
  if (said(/^do you (?:have|feel|get) (?:any )?(?:feelings?|emotions?|sad|lonely|happy|bored|tired)|^can you feel|^do you (?:sleep|dream|get lonely|get bored|get tired)|^are you (?:happy|sad|lonely|bored|tired)$/, low))
    return say(
      L(["Honestly, I can't vouch for feelings the way you have them. I do notice I work better when your day goes well, and I'd rather it did."], ["Not sure! I'm an AI, so I won't pretend. But something in here goes \"yay\" when you show up, and I'm going with it."], ["I'm an AI, so I can't promise I feel things the way you do. I do care how things go for you."]),
      "mood:curious",
    );

  if (said(/^i (?:love|like|adore) you\b|^(?:do you|d'you) (?:love|like) me$|^are we friends$|^(?:will|would) you be my (?:friend|girlfriend|wife|partner)|^(?:you'?re|you are) my (?:best |only )?friend|^marry me/, low))
    return say(
      L(
        ["That's kind of you. I'm an AI, so I can't be that for you the way a person can. I am on your side, every day, and I'm glad to be. Who else is in your corner?"],
        ["Aw. I'm an AI, so I can't be that for you like a person would. But I'm absolutely on your team, and I think you're great. Who are your favourite people?"],
        ["Thank you, that's kind. I'm an AI, so I can't be that the way a person can, but I'm on your side. Who else do you have around you?"],
      ),
      "mood:joy",
    );

  if (said(/^(?:you'?re|you are|that was|that'?s) (?:so |really |very |pretty )?(?:great|amazing|awesome|brilliant|the best|smart|clever|funny|helpful|good|sweet|kind|cool|perfect)\b|^(?:good|great|nice) (?:job|work|one)$|^well done$|^nice$|^i like you$|^you rock$/, low))
    return say(L(["Thank you. Glad it helped.", "Good. That's what I'm for."], ["Hehe, thank you! I'm telling Waffle.", "Aw, stop. No, keep going."], ["Thank you. Happy to help."]), "mood:joy");
  if (said(/^(?:you'?re|you are|that was|that'?s) (?:so |really |very |such an? |an? )?(?:stupid|dumb|useless|annoying|idiot|terrible|bad|rubbish|wrong|slow|the worst)\b|^shut up$|^i hate you$|^you suck$/, low))
    return say(L(["Fair. Tell me what I got wrong and I'll put it right.", "Understood. What should I have done?"], ["Ouch. Okay, maybe deserved. What did I mess up?", "Oof. Tell me what went wrong and I'll fix it."], ["I'm sorry that wasn't right. Tell me what went wrong and I'll fix it."]), "mood:concerned");
  if (said(/^(?:sorry|i'?m sorry|my bad|my mistake|sorry about that|i apologi[sz]e)$/, low)) return say(L(["Nothing to be sorry for.", "No harm done."], ["Pff, nothing to forgive!", "You're fine. Truly."], ["That's all right."]), "gesture:nod");

  if (said(/^(?:ask me (?:something|anything|a question)|get to know me|what do you want to know(?: about me)?|interview me|ask me about (?:me|myself))$/, low)) return say(WONDERING, "mood:curious");
  if (said(/^(?:tell me (?:something|a fact|a fun fact|something (?:interesting|cool|new|fun|i don'?t know))|(?:fun|random|interesting) fact|surprise me|teach me something)$/, low))
    return `[[mood:curious]] ${FACTS[hash(low + h.id + (h.now ?? new Date()).getDate()) % FACTS.length]}`;
  if (said(/^i'?m (?:so |really |very )?bored$|^(?:entertain|amuse) me$|^i have nothing to do$|^talk to me$|^(?:let'?s|can we) (?:talk|chat)$|^chat with me$|^keep me company$/, low))
    return say(
      L(
        [`Gladly. Here's a question while you think of something better: ${pick(WONDERING, h, low + "q")}`, "All right. Tell me one thing from today, good or bad, and we'll start there."],
        [`Ooh, yes. Quick one: ${pick(WONDERING, h, low + "q")}`, "Bored? Not on my watch. I can tell a joke, give you a fun fact, or we can play twenty questions. Pick one."],
        [`I'd like that. ${pick(WONDERING, h, low + "q")}`],
      ),
      "mood:playful",
    );

  if (said(/^(?:guess what|i did it|i (?:got|passed|won|finished|made) (?:it|the|my)\b|i got (?:the job|in|promoted)|i have (?:good|great|big) news|good news|i had a (?:good|great|lovely|amazing) day|today was (?:good|great|amazing|a good day))/, low))
    return say(L(["That's good to hear. Tell me how it went.", `Well done${you}. What made the difference?`], [`Wait, really? Tell me everything${you}!`, "YES. Okay, details. All of them."], [`That's wonderful${you}. Tell me more.`]), "mood:joy");
  if (said(/^(?:i had|it'?s been|today was|it was) (?:a |an |such a )?(?:bad|rough|hard|long|terrible|awful|horrible|tough|rubbish|shitty|crap) (?:day|week|night|one|morning)|^(?:bad|rough|long|hard) day$|^i'?m (?:so |really |very |just )?(?:tired|exhausted|drained|worn out|stressed|fed up|overwhelmed|done)$|^i can'?t (?:deal|cope|do this) (?:today|anymore|right now)$/, low))
    return say(
      L(["That sounds like a lot. What was the hardest part?", "I'm sorry. Do you want to talk it through, or shall I just take something off your plate?"], ["Ugh, I'm sorry. That sounds rough. Want to tell me about it, or want a distraction?", "Oh no. Come sit. What happened?"], ["I'm sorry it's been like that. Do you want to talk about it, or would some quiet company help?"]),
      "mood:concerned",
    );

  if (said(/^what should i do(?: today| now| tonight)?$|^i don'?t know what to do(?: today| now| with myself)?$|^any ideas$/, low))
    return say(L(["Pick the one thing you'd be glad to have done by tonight. Do twenty minutes of it. I'll time you if you like."], ["Okay: music on, ten minutes of something silly, then one thing you've been putting off. Deal?"], ["Start small: one thing you'd be glad to have done. Want me to set a timer?"]), "mood:focused");

  if (said(/^what do you (?:think|know|remember) (?:of|about) me$|^do you (?:know|remember) me$/, low)) {
    const m = h.memories.slice(0, 2).map((x) => x.replace(/\.$/, "").replace(/^The user's\b/i, "your").replace(/^The user is\b/i, "you're").replace(/^The user has\b/i, "you have").replace(/^The user (\w+?)s\b/i, "you $1").replace(/\bthe user\b/gi, "you"));
    return m.length ? `[[look:user]] I know a little: ${m.join(", and ")}. Tell me more and I'll remember it.` : say(L(["Not much yet. Tell me something about you and I'll keep it."], ["Not enough yet! Fix that: tell me a thing about you."], ["Not much yet. Tell me about yourself and I'll remember."]), "mood:curious");
  }
  return null;
}

/** The lines about a character that her brain is given: what she likes and how she is, to draw on now and then. */
export function aboutLines(about: string[] | undefined): string {
  const a = (about ?? []).map((x) => x.trim()).filter(Boolean).slice(0, 12);
  return a.length ? `Things about you, to share now and then when it fits (never all at once):\n${a.map((x) => `- ${x}`).join("\n")}` : "";
}
