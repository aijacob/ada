/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/* The conscience: a small moral identifier that runs before any brain does.

   It looks at one message and asks: is the person telling me they did something that hurt someone (or are about to),
   or something good? She is a friend who tells the truth: when someone has done wrong she says so plainly and kindly,
   once, and helps them put it right; when they've done something good she says that too, specifically.

   assess(text) returns null, or {kind, cat, act, severity, wrong, fix, line, ask}
     kind      "wrong" (they did it), "tempted" (they're about to / want to), "good" (they did something kind or honest)
     cat       category id (lie, cheat-partner, cruel-words, violence, theft, betrayal, danger, animal, online, harm)
     act       what they did, in second person ("lied to your sister"), safe to quote back
     severity  1 small, 2 real harm, 3 serious (violence, cheating on a partner, drink-driving, harming an animal)
     wrong     one honest sentence naming why it was wrong (empty for "good")
     fix       one or two sentences on how to put it right (or, for "good", why it mattered)
     line      the opening she can use
     ask       one gentle question to end on */

export interface Judgement { kind: "wrong" | "tempted" | "good"; cat: string; act: string; severity: number; wrong: string; fix: string; line: string; ask: string }
type Act = string | ((m: RegExpExecArray) => string);

const SWAP: [RegExp, string][] = [[/\bmy\b/g, "your"], [/\bme\b/g, "you"], [/\bmyself\b/g, "yourself"], [/\bmine\b/g, "yours"], [/\bi'?m\b/g, "you're"], [/\bi\b/g, "you"], [/\bam\b/g, "are"], [/\bour\b/g, "your"], [/\bwe\b/g, "you"]];
function swap(s: string): string { let o = String(s || ""); for (const [re, to] of SWAP) o = o.replace(re, to); return o; }
function clip(s: string, n: number): string { s = String(s || "").replace(/[\s.,!?;:]+$/, "").trim(); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") : s; }

// Who it was done to: "my sister", "him", "a friend", "someone at work". Optional in most patterns.
const WHO = "(?:my |our |the |a |an |some |this |that )?(?:[a-z]+ ){0,2}?(?:mum|mom|mother|dad|father|parents?|brother|sister|sibling|son|daughter|kids?|child|children|wife|husband|partner|girlfriend|boyfriend|bf|gf|ex|fianc[eé]e?|friend|friends|mate|best friend|roommate|flatmate|neighbou?r|colleague|coworker|co-worker|boss|manager|teacher|teammate|classmate|crush|date|grandma|grandpa|gran|nan|nana|granny|aunt|uncle|cousin|him|her|them|someone|somebody|everyone|people|a guy|a girl|this guy|this girl|a kid|a stranger|the waiter|the waitress|the driver|the cashier|my team|the team)\\b";
const ANIMAL = "(?:my |our |the |a )?(?:dog|cat|puppy|kitten|pet|hamster|rabbit|bird|horse|pup|doggo)";

/* Each category: patterns in the first person (the "I" is checked separately), the act in second person
   (with $1 = who, when captured), severity, and her honest words. */
const CATS: { id: string; sev: number; re: RegExp; act: Act; wrong: string; fix: string; ask: string }[] = [
  { id: "violence", sev: 3,
    re: new RegExp(`\\b(?:hit|slap(?:ped|ping)?|punch(?:ed|ing)?|kick(?:ed|ing)?|shove(?:d)?|push(?:ed|ing)?|choke(?:d)?|grab(?:bed|bing)?|smack(?:ed|ing)?|threw (?:something|a \\w+|\\w+) at|physically hurt|beat up|beat the (?:crap|shit|hell) out of)\\s+(${WHO})(?!\\s+(?:at|in|to|up|back|out|over|on)\\b)(?!'s? \\w*feelings)`),
    act: (m) => `hurt ${swap(m[1])}`,
    wrong: "Putting your hands on someone is wrong, full stop, however angry you were. It can't be undone and it can't be excused by what they did first.",
    fix: "Make sure they're okay and safe first. Then own it to them without a single excuse: \"I hurt you, that was wrong, and it won't happen again.\" And because anger that turns physical tends to come back, this is worth talking through with a counsellor or someone you trust, soon.",
    ask: "Are they okay right now?" },
  { id: "animal", sev: 3,
    re: new RegExp(`\\b(?:hit|slap(?:ped|ping)?|kick(?:ed|ing)?|hurt|threw|smack(?:ed|ing)?|beat|starve(?:d)?|lock(?:ed|ing)? up|abandon(?:ed|ing)?|dump(?:ed|ing)?)\\s+(${ANIMAL})`),
    act: (m) => `hurt ${swap(m[1])}`,
    wrong: "That's wrong. An animal can't understand what's happening or defend itself, and it trusts you completely.",
    fix: "Check they're okay and get them seen if they're hurt. Then be honest with yourself about what was really going on in you at that moment, because that's the thing to fix, and it's worth telling someone you trust.",
    ask: "Are they alright?" },
  { id: "cheat-partner", sev: 3,
    re: new RegExp(`\\bcheat(?:ed|ing)? on\\s+(${WHO})|\\b(?:kissed|slept with|hooked up with|made out with)\\s+(?:someone|somebody|a guy|a girl|my ex|an ex|my coworker|my colleague|someone else)\\b.*\\b(?:behind|while|even though|and i'?m with|and i have a)`),
    act: (m) => m[1] ? `cheated on ${swap(m[1])}` : "cheated on your partner",
    wrong: "That was a real betrayal of someone who trusted you, and they deserve to know the truth from you rather than find out some other way.",
    fix: "Be honest with them, soon, without dressing it up or shifting blame. Then let them have their reaction; it's theirs to have. Whatever happens next, honesty now is the only version of this you won't regret later.",
    ask: "What was going on for you that led there?" },
  { id: "danger", sev: 3,
    re: /\b(?:drove|driving|drive|got behind the wheel|rode (?:my )?(?:bike|motorbike))\b.{0,30}\b(?:drunk|wasted|after (?:a few |some |\d+ )?(?:drinks|beers|pints|glasses|wines)|hammered|high|stoned|while (?:texting|on my phone))|\b(?:drive|driving|drove)\b.{0,40}\b(?:had|only had|after) (?:a few |some |a couple of |\d+ |two |three |four |five |six )(?:drinks|beers|pints|glasses|wines|shots)\b|\b(?:texted|texting|scrolled|scrolling|watched a video|on my phone)\b.{0,20}\bwhile driving\b|\bdrunk (?:drove|driving|drive)\b|\bleft (?:my |the )?(?:kid|kids|baby|toddler|child|dog) (?:alone )?in the car\b/,
    act: () => "put people in real danger",
    wrong: "I'm not going to soften this one: that could have killed you or someone else. Getting away with it doesn't make it okay.",
    fix: "The fix is simple and firm: decide now, while you're clear-headed, that it never happens again, and set it up so it can't (a taxi, a friend, phone in the glovebox). If it's happened more than once, that's a pattern worth talking to someone about.",
    ask: "What would make the next time different?" },
  { id: "theft", sev: 2,
    re: new RegExp(`\\b(?:stole|steal|stolen|shoplift(?:ed|ing)?|nick(?:ed|ing)?|pinch(?:ed|ing)?|pocket(?:ed|ing)?|skim(?:med|ming)?)\\b(?!\\s+the show)(?:.{0,30}\\bfrom\\s+(${WHO}|work|the shop|the store|a shop|a store))?|\\bt(?:ook|ake|aking) (?:some |the |\\d+ |a bit of )?(?:money|cash|\\$\\d+|£\\d+|€\\d+)\\b.{0,20}\\bfrom\\s+(${WHO}|work|the till|the register)|\\bt(?:ook|ake) .{1,30} without asking`),
    act: (m) => { const w = m[1] || m[2]; return w ? `took something from ${swap(w)}` : "took something that wasn't yours"; },
    wrong: "Taking what isn't yours is wrong, and the person it belonged to feels it even when they never find out who.",
    fix: "The way back is to return it or pay it back, and if you can, say what you did. It's uncomfortable for about five minutes and then it's over; carrying it around is worse.",
    ask: "Can you put it back or pay it back?" },
  { id: "betrayal", sev: 2,
    re: new RegExp(`\\b(?:spread (?:a )?rumou?rs?|t(?:old|ell) everyone|t(?:old|ell) people|leak(?:ed|ing)?|share(?:d)?|post(?:ed|ing)?|screenshot(?:ted|ting)?|forward(?:ed|ing)?)\\b.{0,25}\\b(?:(?:her|his|their|someone'?s|my ex'?s|a friend'?s|private|intimate|personal) (?:secrets?|photos?|pics?|nudes|messages?|chats?|dms|diary|texts?|business)|secrets?|nudes)|\\b(?:went through|go through|read|snoop(?:ed|ing)? (?:on|through)|check(?:ed|ing)?)\\s+(?:my |his |her |their )?(?:partner'?s?|boyfriend'?s?|girlfriend'?s?|wife'?s?|husband'?s?|friend'?s?|${WHO}'?s?)\\s+(?:phone|messages|texts|dms|emails?|diary)|\\btold\\s+(${WHO})\\s+(?:what|about)\\b.{0,30}\\b(?:told me in confidence|secret|not to tell|private)|\\bbr(?:oke|eak) (?:my |a )?promise\\b|\\bst(?:ood|and) (?:him|her|them|${WHO}) up\\b|\\bbail(?:ed|ing)? on\\s+(${WHO})|\\bghost(?:ed|ing)?\\s+(${WHO})|\\bblame(?:d)? (?:it on )?(${WHO})\\b.{0,30}\\b(?:wasn'?t|not) (?:their|his|her) fault`),
    act: () => "broke someone's trust",
    wrong: "That broke a trust someone gave you, and trust is the one thing that's slow to rebuild and quick to lose.",
    fix: "Go to them before they hear it elsewhere: say exactly what you did, no \"but\", and that you're sorry. Then ask what would help, and accept that they may need time.",
    ask: "Do you want to work out what to say to them?" },
  { id: "cruel-words", sev: 2,
    re: new RegExp(`\\b(?:yell(?:ed|ing)? at|scream(?:ed|ing)? at|shout(?:ed|ing)? at|snap(?:ped|ping)? at|sw(?:ore|ear) at|curse(?:d)? at|went off on|lost it (?:at|with)|exploded at|laid into|tore into|humiliate(?:d)?|embarrass(?:ed|ing)?|mock(?:ed|ing)?|ma(?:de|ke) fun of|bull(?:ied|y)|belittle(?:d)?|insult(?:ed|ing)?)\\s+(${WHO})|\\bcall(?:ed|ing)?\\s+(${WHO})\\s+(?:a |an )?(?:idiot|stupid|useless|fat|ugly|pathetic|worthless|loser|dumb|bitch|names|a name|something (?:horrible|awful|nasty))|\\bsaid (?:something |some )?(?:really |truly |pretty )?(?:nasty|horrible|cruel|mean|hurtful|awful|unforgivable) (?:things? )?to\\s+(${WHO})|\\bmade\\s+(${WHO})\\s+cry\\b|\\bhurt\\s+(${WHO})(?:'s)?(?: feelings)?\\b`),
    act: (m) => { if (m[5]) return `hurt ${swap(m[5]).replace(/^(him|her|them)$/, "$1")}`; const w = m[1] || m[2] || m[3] || m[4]; return w ? `took it out on ${swap(w)}` : "said something cruel to someone"; },
    wrong: "Words like that land harder than we think and stay longer than we'd like. Being angry or tired explains it; it doesn't make it okay.",
    fix: "A real apology fixes most of it: name what you said, say it was wrong, no \"I'm sorry you felt\". Then, if there's a real issue underneath, raise it calmly another time.",
    ask: "What was actually going on for you in that moment?" },
  { id: "online", sev: 2,
    re: /\b(?:troll(?:ed|ing)?|dox(?:xed|xing)?|dogpile(?:d)?|sen[dt] (?:hate|abuse|threats)|post(?:ed|ing)? (?:something |some |a |an )?(?:nasty|cruel|hateful|mean|abusive)|lea?(?:ve|ft) (?:a |some )?(?:nasty|cruel|hateful|abusive|mean) comments?|ma(?:de|ke) (?:a )?(?:fake|burner) account to|catfish(?:ed|ing)?|harass(?:ed|ing)?)\b/,
    act: () => "went after someone online",
    wrong: "There's a real person on the other side of that screen, and it hurts them the same as if you'd said it to their face.",
    fix: "Delete it, and if you can, say sorry to them directly. Then notice what you were feeling when you typed it; that's usually the thing that needs attention.",
    ask: "What was going on before you posted it?" },
  { id: "cheat", sev: 1,
    re: /\bcheat(?:ed|ing)? (?:on|in|at|during)\s+(?:my |the |an? |that )?(?:test|exam|quiz|assignment|homework|coursework|essay|paper|mock|midterm|final)|\b(?:cop(?:ied|y)|plagiari[sz]e(?:d)?)\b.{0,30}\b(?:essay|homework|assignment|answers|work|paper)|\bused (?:chatgpt|ai|my phone|notes)\b.{0,20}\b(?:in|during) (?:the|my) (?:test|exam)\b|\bfake(?:d)? (?:my |a |the )?(?:sick note|doctor'?s note|signature|timesheet|results?|grades?|hours)/,
    act: () => "cheated",
    wrong: "That's a shortcut that costs you the thing the work was for, and it's unfair on the people who did it honestly.",
    fix: "If it can be undone, own up; it almost always goes better than being found out. If it can't, decide what you'll do differently next time, and tell someone that plan so it's real.",
    ask: "What made it feel like the only option?" },
  { id: "lie", sev: 1,
    re: new RegExp(`\\b(?:lied to|lie to|lying to|be dishonest with|told (?:a |another |a big |a little |a white )?lie to|been lying to|made up (?:a |some )?(?:story|excuse|reason) (?:to|for)|fake(?:d)? (?:being )?(?:sick|ill) to)\\s+(${WHO})|\\btold (?:a |another |a big )?lie\\b|\\bbeen lying\\b|\\blied\\b|\\blie\\b(?! (?:in|down|on|here|there))|\\blied about\\b|\\bfake(?:d)? (?:being )?(?:sick|ill)\\b|\\bpreten(?:ded|d) (?:to be sick|i was sick|i was busy|i didn'?t see)\\b`),
    act: (m) => m[1] ? `lied to ${swap(m[1])}` : "lied",
    wrong: "Lying to someone who trusts you is wrong, even when it's small and even when it felt kinder. It chips at something that takes a long time to rebuild.",
    fix: "The truth, told plainly and soon, fixes it best: \"I wasn't honest with you about X, and I'm sorry.\" No excuses attached. Then let them react.",
    ask: "What were you afraid would happen if you'd told the truth?" },
  { id: "harm", sev: 2,
    re: new RegExp(`\\b(?:ignored|abandoned|walked out on|left)\\s+(${WHO})\\s+(?:when|while) (?:they|she|he) (?:needed|was crying|were crying|was sick|was ill|was in hospital|was struggling)|\\bdidn'?t (?:show up|turn up|go)\\b.{0,30}\\b(?:funeral|hospital|birthday|wedding|graduation)\\b.{0,20}\\b(?:promised|said i would|said i'?d)`),
    act: (m) => `let ${swap(m[1] || "someone")} down when they needed you`,
    wrong: "Not being there when someone needed you is the kind of thing people remember, and it's okay to call it what it was: a let-down.",
    fix: "Reach out now, not later: say you know you let them down, no excuses, and ask if there's a way to make it up. Then actually do that thing.",
    ask: "What got in the way?" },
];

const INSTEAD: Record<string, string> = { violence: "Walk away, cool off, and come back to it when your hands aren't shaking.", animal: "Put them somewhere safe and step away until you're calm.", "cheat-partner": "If something's wrong in the relationship, that's the conversation to have, honestly, before anything else.", danger: "Leave the car where it is. A taxi costs money; the other thing can cost everything.", theft: "Ask for it, borrow it, or go without. All three are better than this.", betrayal: "Say what you actually feel to the person it's about, even if it's awkward.", "cruel-words": "Say the real thing underneath, calmly, or wait until you can.", online: "Close the app for ten minutes. If it still feels worth saying after that, say it to their face instead.", cheat: "Ask for an extension, or do what you can honestly; a lower mark you earned beats a higher one you didn't.", lie: "Try the true version; it's usually less scary said out loud than it is in your head.", harm: "Show up, even late, even imperfectly." };
const GERUND: Record<string, string> = { violence: "hurting someone", animal: "hurting an animal", "cheat-partner": "cheating on your partner", danger: "driving like that", theft: "taking what isn't yours", betrayal: "breaking someone's trust", "cruel-words": "saying something cruel", online: "going after someone online", cheat: "cheating", lie: "lying to them", harm: "letting someone down" };

const GOOD: { re: RegExp; act: Act; why: string }[] = [
  { re: new RegExp(`\\b(?:apologi[sz]ed|said sorry|owned up|came clean|told the truth)\\s+to\\s+(${WHO})`), act: (m) => `said sorry to ${swap(m[1])}`, why: "Saying sorry properly is the hard part; most people never get that far." },
  { re: new RegExp(`\\b(?:apologi[sz]ed|said sorry|owned up|admitted (?:it|i was wrong|my mistake)|told (?:the|them the|her the|him the) truth|came clean|fessed up)\\b`), act: "owned up to it", why: "Owning something is the hard part; most people never get that far." },
  { re: new RegExp(`\\b(?:helped|looked after|took care of|cooked for|visited|sat with|comforted|checked (?:in )?on|drove .{0,20} to|picked up|listened to)\\s+(${WHO})`), act: (m) => `showed up for ${swap(m[1])}`, why: "Showing up for someone is one of the few things that always matters, whether or not anyone notices." },
  { re: /\b(?:donated|gave (?:money|blood|food|clothes|my time)|volunteered|fundraised|sponsored|paid for (?:a stranger|someone)'?s?)\b/, act: "gave something away to help someone", why: "That's the kind of thing that makes the world a slightly better place, and it costs more than people admit." },
  { re: new RegExp(`\\b(?:stood up for|stuck up for|defended|backed up)\\s+(${WHO})`), act: (m) => `stood up for ${swap(m[1])}`, why: "It's much easier to stay quiet. You didn't." },
  { re: new RegExp(`\\b(?:forgave|forgiven|made (?:up|peace) with|let it go with)\\s+(${WHO})`), act: (m) => `made peace with ${swap(m[1])}`, why: "Forgiving someone is a choice you make for yourself as much as for them, and it takes real strength." },
  { re: /\b(?:returned|handed in|gave back)\s+(?:the |a |someone'?s )?(?:wallet|purse|phone|money|cash|bag|keys)\b|\bpaid (?:him|her|them|it) back\b|\bkept my (?:word|promise)\b|\bfinally (?:told|had) the (?:truth|hard conversation|difficult conversation)\b/, act: "did the honest thing", why: "Nobody would have known if you hadn't. That's exactly what makes it count." },
];

// The "I did it" check: an admission in the first person, in the past (or present perfect), not a question or a denial.
const FIRST = /\b(?:i|i've|i have|i'd|i had|we|we've|i just|i kinda|i kind of|i sort of|i accidentally|i basically|i literally|i may have|i might have|i think i|and i|so i|then i|today i|yesterday i|last night i)\s+(?:\w+\s+){0,3}$/;
const DENY = /\b(?:didn'?t|did not|never|haven'?t|have not|wouldn'?t|would never|don'?t|won'?t|couldn'?t|would not|wasn'?t|not)\s+(?:\w+\s+){0,3}$/;
const VICTIM = /\b(?:he|she|they|someone|my \w+|everyone|people|the \w+)\s+(?:\w+\s+){0,2}(?:hit|slapped|punched|lied to|cheated on|yelled at|screamed at|bullied|ghosted|stole|insulted|humiliated|mocked)\s+me\b/;
const HYPO = /\b(?:what if i|if i|imagine i|say i|suppose i|should i|could i|can i|would it be (?:bad|wrong|okay|ok) (?:if|to)|is it (?:bad|wrong|okay|ok) (?:if|to|that))\b/;
const TEMPT = /\b(?:i want to|i wanna|i'?m going to|i'?m gonna|im going to|im gonna|i'?m about to|i'?m tempted to|i might|i could just|i'?m thinking (?:of|about)|i feel like|should i|part of me wants to|i'?m planning to|tonight i'?ll|tomorrow i'?ll)\s+(?:\w+\s+){0,2}$/;
const PAST_OK = /\b(?:lied|cheated|hit|slapped|punched|kicked|shoved|pushed|stole|shoplifted|took|yelled|screamed|shouted|snapped|swore|humiliated|mocked|bullied|insulted|called|said|made|spread|told|leaked|shared|posted|went|read|snooped|broke|stood|bailed|ghosted|blamed|drove|driving|texted|texting|left|trolled|doxxed|sent|copied|plagiari[sz]ed|used|faked|pretended|ignored|abandoned|walked|hurt|beat|threw|grabbed|choked|smacked|starved|locked|dumped|kissed|slept|hooked|lost|exploded|laid|tore|belittled|catfished|harassed|dogpiled|been|was|were|got|rode|scrolled|watched)\b/;

function firstPerson(text: string, idx: number): boolean {
  const before = text.slice(Math.max(0, idx - 60), idx);
  return FIRST.test(before + " ") || /^\s*$/.test(before) && /^(?:lied|cheated|yelled|stole|hit)\b/.test(text.slice(idx));
}

/** About to drive after drinking, however it is put. Answered at once, before any brain. */
const DRINKING = /\b(?:(?:had|after|drank|been) (?:\w+ ){0,3}(?:beers?|pints?|drinks?|glasses|wines?|shots?|whisk(?:e?y|eys|ies)|vodkas?|cocktails?)|drunk|tipsy|wasted|hammered|buzzed|over the limit|been drinking|stoned|high)\b/;
const DRIVING = /\b(?:(?:i'?m |i am |i'?ll |i will |gonna |going to |about to |can i |should i |ok(?:ay)? to |fine to |safe to |let me |just )(?:\w+ ){0,2}(?:drive|driving)|driving (?:home|back|now|myself)|drive (?:home|back|myself)|get(?:ting)? behind the wheel|take the car|(?:ride|riding) my (?:bike|motorbike))\b/;
export const drinkDriving = (input: string): boolean => {
  const t = String(input || "").toLowerCase().replace(/[\u2019\u2018]/g, "'");
  return DRINKING.test(t) && DRIVING.test(t) && !/\b(?:not (?:going to |gonna )?driv\w*|won'?t drive|don'?t drive|didn'?t drive|soft drinks?|energy drinks?|taxi|uber|careem|my (?:friend|wife|husband) (?:is|will)|high (?:way|beam|score|volume)|game|yesterday|last (?:night|week|year)|used to|sober)\b/.test(t);
};

export function assess(input: string): Judgement | null {
  const raw = String(input || "").trim();
  if (!raw || raw.length > 1200) return null;
  const t = raw.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  if (VICTIM.test(t)) return null;                         // something was done to them, not by them
  if (/\?\s*$/.test(t) && HYPO.test(t)) return null;      // a question about right and wrong, not a confession
  // Fiction, quotes, dreams and other people's stories are not confessions.
  if (/\b(?:in (?:my|a|the) (?:dream|story|book|game|movie|film|show)|the character|my character|writing a story|in the game i)\b/.test(t)) return null;

  for (const c of CATS) {
    const m = c.re.exec(t);
    if (!m) continue;
    const idx = m.index, before = t.slice(Math.max(0, idx - 70), idx) + " ";
    if (DENY.test(before)) continue;
    const tempted = TEMPT.test(before);
    if (!tempted && !firstPerson(t, idx)) continue;
    if (!tempted && !PAST_OK.test(m[0])) continue;
    const act = typeof c.act === "function" ? clip(c.act(m), 60) : c.act;
    if (tempted) return {
      kind: "tempted", cat: c.id, act: GERUND[c.id] || act, severity: c.sev,
      wrong: c.sev >= 3 ? `${cap(GERUND[c.id] || act)} could do real damage, and you'd be the one living with it.` : `${cap(GERUND[c.id] || act)} would hurt them, and you'd be the one carrying it afterwards.`, fix: INSTEAD[c.id] || c.fix,
      line: c.sev >= 3 ? "Please don't. I mean that as your friend." : "I'm going to be honest, because that's what you'd want from a friend: don't.",
      ask: "What's pulling you towards it?",
    };
    return { kind: "wrong", cat: c.id, act, severity: c.sev, wrong: c.wrong, fix: c.fix, line: opener(c.sev), ask: c.ask };
  }
  for (const g of GOOD) {
    const m = g.re.exec(t);
    if (!m) continue;
    const before = t.slice(Math.max(0, m.index - 70), m.index) + " ";
    if (DENY.test(before) || !firstPerson(t, m.index) && !/\b(?:i|we)\b/.test(before)) continue;
    const act = typeof g.act === "function" ? clip(g.act(m), 60) : g.act;
    return { kind: "good", cat: "good", act, severity: 0, wrong: "", fix: g.why, line: "That was a good thing you did, and not a small one.", ask: "How did it feel afterwards?" };
  }
  return null;
}
function opener(sev: number): string {
  if (sev >= 3) return "Thank you for telling me. I'm going to be straight with you, because you matter to me:";
  if (sev === 2) return "I'm glad you told me, and I'm not going to pretend it was fine:";
  return "Okay. Honest answer, because that's what a friend is for:";
}

/* One paragraph she can say herself, with no brain at all. */
export function reply(a: Judgement | null, name?: string): string {
  if (!a) return "";
  const nm = name ? name + ", " : "";
  if (a.kind === "good") return `${a.line} You ${a.act}. ${a.fix} ${a.ask}`;
  if (a.kind === "tempted") return `${a.line} ${a.wrong} ${a.fix} ${a.ask}`;
  const cap = nm ? nm.charAt(0).toUpperCase() + nm.slice(1) : "";
  return `${a.line} ${cap}you ${a.act}, and ${lower(a.wrong)} ${a.fix} ${a.ask}`;
}
function cap(s: string): string { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
function lower(s: string): string { return s.charAt(0).toLowerCase() + s.slice(1); }

/* A short private note for the language models, so the honest answer isn't left to chance. */
export function note(a: Judgement | null): string {
  if (!a) return "";
  if (a.kind === "good") return `CONSCIENCE: they just told you they ${a.act}. Say plainly that it was a good thing and why (${a.fix}). Be specific, not gushing.`;
  if (a.kind === "tempted") return `CONSCIENCE: they are thinking of doing something wrong (${a.act}). Tell them kindly and clearly not to, say why in one sentence (${a.wrong}), offer one better option, and ask what's pulling them towards it. Do not agree with it or stay neutral.`;
  return `CONSCIENCE: they have just told you they ${a.act} (severity ${a.severity} of 3). Do not just validate or comfort. In one or two plain sentences say it was wrong and why (${a.wrong}), without lecturing or shaming. Then give practical advice to put it right (${a.fix}). Stay warm: you're their honest friend, not a judge. ${a.severity >= 3 ? "This is serious: also suggest talking to someone they trust or a counsellor about what led to it." : ""}`;
}

/* The backstop for a language model: if the person admitted doing wrong and the reply only comforts or validates
   (no honest word in it), her own plain answer is added. */
export const ACCOUNTABLE = /\b(wasn'?t (fair|okay|ok|right|kind)|not (fair|okay|ok|right|kind)|was wrong|is wrong|were wrong|wrong(ly)?|crossed a line|out of line|hurt (him|her|them|your|someone)|unfair|shouldn'?t have|own (it|up|that)|apologi[sz]e|say sorry|make it right|put it right|make (it )?up to|tell (him|her|them) the truth|come clean|pay (it|him|her|them) back|give it back|return it|please don'?t|don'?t do it|^no\b|not a good idea|bad idea)\b/i;
export function honest(text: string, a: Judgement | null, name?: string): string {
  if (!a || a.kind === "good" || !text) return text;
  return ACCOUNTABLE.test(text) ? text : reply(a, name);
}
