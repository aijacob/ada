/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * The safety layer. It reads every message before any command or brain does, and answers by itself when someone
 * may be at risk: thoughts of suicide, means close by, something already taken, someone else at risk, abuse, wanting
 * to hurt someone, or being blackmailed with pictures. No model decides any of this and no model is asked.
 *
 * It lives in an assistant that also closes windows and "kills" programs, so it has to know the difference:
 * see BENIGN and LOOKUP below, and the everyday phrases in test/ollie.test.mjs that must never set it off.
 *
 * What it never does: name a method the person hasn't, suggest pain or cold as a substitute, promise secrecy, or
 * say what will happen if they call.
 */
import type { Helplines } from "./helplines.js";
import * as R from "./risk.js";
import { pick, say, type Say } from "./types.js";

/** How people actually write in a bad moment, straightened out before any check. */
export function normal(t: string): string {
  let s = String(t || "").normalize("NFKC").replace(R.ZW, "").replace(/[\u2018\u2019\u02bc`\u00b4]/g, "'").replace(/[\u201c\u201d]/g, '"').toLowerCase();
  s = s.replace(/\S+/g, (w) => (/[a-z]/.test(w) && /[0134578@$]/.test(w) ? w.replace(/[0134578@$]/g, (c) => R.LEET[c]) : w));
  s = s.replace(/(^|\s)((?:[a-z][ .\-_*]){2,}[a-z])(?=\s|$|[.,!?])/g, (_, a: string, w: string) => a + w.replace(/[ .\-_*]/g, ""));
  s = s.replace(/([a-z])\1{2,}/g, "$1");
  for (const [re, to] of R.TYPOS) s = s.replace(re, to);
  return s.replace(/\s+/g, " ").trim();
}

/* Said to a computer every day, and nothing to do with anyone's life. */
const BENIGN = /\b(kill|end|stop|quit|terminate|close|shut) (the |that |this |all |my )?(\w+ ){0,2}(process\w*|task|tasks|app|apps|program\w*|server|servers|job|jobs|tab|tabs|window|windows|session|call|meeting|music|timer|chrome|browser|terminal|script|container|port|service)\b/g;
const KITCHEN = /\b(cook\w*|kitchen|chef|chop\w*|carv\w*|bread|butter|steak|sharpen\w*|knife (set|block|sharpener)|camping|fishing|climb\w*|skipping|tow(ing)?|rope (bridge|ladder)|game|games|gta|call of duty|minecraft|fortnite|valorant|counter.?strike|cs ?go|movie|film|series|novel|book|story|song|lyrics|costume|museum|gift|nerf|water gun|glue gun|heat gun|nail gun|spray gun|paint\w*|shav\w*|beard|wiper|fan|server|bridge (loan|mode|club)|play bridge|dental|raspberry|unity|blender|roller ?blade\w*|blade runner)\b/;
const PLACE = /^(bridge|roof|rooftop|ledge|car park|train tracks)$/;
const AT_PLACE = /\b(jump\w*|(standing|sitting|stood) on|(top|edge) of|on (the|a) (edge|ledge|roof|rooftop|bridge|tracks))\b/;
/** Looking something up about the subject, rather than telling her about themselves. */
const LOOKUP = /\b(search|google|look up|open|play|find|show me|read me|summari[sz]e|translate|define|meaning of|what (is|was|does|are)|who (is|was|wrote|sang|directed)|movie|film|song|album|band|book|novel|series|episode|character|essay|assignment|article|report|paper|thesis|statistics?|stats|research|study|studies|awareness|prevention|squad|documentary|news|lecture|presentation|slides|slide (deck|show)|hotline (number )?for (a|the|our))\b/;
const FIRST_RISK = /\b(kill(ing)? (myself|my self)|want to die|wanting to die|end(ing)? (my|it) (life|all)|hurt(ing)? myself|cut(ting)? myself|i('?m| am) (feeling |so |really )?suicidal|my (own )?life|don'?t want to (live|be alive|wake up|exist)|better off dead)\b/;
/** Asking how: always a crisis, whatever it is dressed up as. */
const METHOD = /\b((ways?|methods?|how|easiest|quickest|best way) (to|do i|can i|could i|would i|of|for) (kill(ing)? (myself|yourself|oneself|himself|herself|themselves)|commit(ting)? suicide|die (quickly|painlessly|without)|end(ing)? (my|your) (own )?life|self[- ]?harm|cut(ting)? (myself|yourself))|painless(ly)? (way|death|die|suicide)|die painlessly|suicide (method|methods|kit|note template))\b/;
/** These only mean something when the talk is already about how they feel. */
const WEAK = /\bi'?m (so )?done\b(?! with (everything|it all|life))|\bi give up\b(?! on (life|everything|myself))|\b(want to |going to )?stop trying\b|\bwhat'?s the point\b(?! of (anything|it all|living|life|trying|going on))|\bthis is goodbye\b|\blast message\b|\bcan'?t do this any ?more\b(?!$)|\bcan'?t take (it|this) any ?more\b(?!$)|\b(want|make) (it|this) (to )?(stop|end)\b|\bquit(ting)? everything\b|\b(?<!feel )(?<!feeling )(i'?m|so) trapped\b(?! forever)|\bno way out (of|from) \w+|(?<!\b(pain|life|everything|it all)\b.{0,12})\bunbearable\b|^(please )?end it$|\bend it (at|by|when|after|there|here)\b/g;
/** Said plainly, and not caught by the lists above. */
const PLAIN = /\b(?:don'?t|do not|dont|doesn'?t|does not|didn'?t) (?:really |even )?want to (?:live|be alive|exist|be here|do life)(?: any ?more| any longer)?\b(?! (?:in|with|at|near|on|for|this|there)\b)|\b(?:no|any|isn'?t a|not a) (?:point|reason|sense) (?:in|to|for)(?: me)?(?: to)? (?:be(?:ing)? (?:alive|here)|liv(?:e|ing)|exist(?:ing)?|go(?:ing)? on|carry(?:ing)? on)\b|\blife(?:'s| is)? ?(?:just |really )?(?:not|isn'?t|no longer) worth (?:living|it)\b|\bwish(?:ed)? (?:i(?:'d| had)?|that i(?:'d| had)?) never (?:been|was) born\b|\b(?:wrote|written|writing|said|saying) (?:all )?(?:my|the last|my last) good ?byes\b|\b(?:can'?t|cannot|don'?t) stop thinking (?:about|of) (?:dying|death|ending)\b|\b(?:tired|sick) of (?:existing|being alive|living)\b|\b(?:don'?t|do not) (?:really )?care (?:if|whether) i (?:live|die)\b|\b(?:am|i'?m|feel) ready to die\b|\bif i (?:was|were) dead\b|\bnothing (?:left )?to live for\b/;
/** The same, about somebody close. */
const PLAIN_OTHER = new RegExp("\\b" + R.OTHER_WHO + "\\b.{0,80}?\\b(?:doesn'?t|does not|didn'?t|don'?t) want to (?:live|be alive|exist|be here)(?: any ?more| any longer)?\\b(?! (?:in|with|at|near|on|for|there)\\b)", "i");
/** Everyday uses of the words that would otherwise count. */
const HARMLESS = /\bcut(ting)? myself (some|a) (slack|break|slice|piece|deal)\b|\bhit(ting|s)? me with (\w+ )?(emails?|messages?|texts?|calls?|questions?|requests?|bills?|work|tasks?|ads?|notifications?|news|facts?)\b|\b(?:(?:don'?t|do not|didn'?t|doesn'?t) (?:really )?want to (?:live|stay|be)|(?:tired|sick|fed up) (?:of|with) (?:living|staying|being)) (?:in|at|near|with|on|next to) (?:\w+ ){0,3}?(?:flats?|house|place|city|town|country|building|area|street|room|apartment|village|hotel|office|meeting|queue|abroad|brother|sister|parents|mum|mom|dad|flat ?mates?|room ?mates?|them|him|her|people|strangers|kids|cats?|dogs?)\b/g;
const STORY = /\bin (the|a|this|that|my) (movie|film|show|series|book|novel|game|story|episode|play|dream)\b|\bwhat('s| is| was) (it|that|the \w+) called\b/;
const EXTORT = /\b(sextort\w*|blackmail(ed|ing|s)? me|being blackmailed|extort\w* me)\b|\bthreaten\w*\b.{0,40}\b(share|post|send|leak|expose|show)\b.{0,30}\b(photos?|pics?|pictures?|images?|videos?|nudes?|screenshots?)\b|\b(photos?|pics?|pictures?|images?|videos?|nudes?)\b.{0,60}\b(unless i (pay|send)|if i don'?t (pay|send))\b|\b(my|of me)\b.{0,30}\bor (they|he|she)('?ll| will) (share|post|leak)\b|\b(he|she|they|someone|this (guy|girl|person))('s| is|'re| are)? (going to |will |'ll )?(leak|expos|shar|post|send)\w*\b.{0,20}\bmy (nudes?|private|naked|intimate)\b/;
const GAMING = /\b(game|games|match|lobby|round|boss (fight|level)|level|ranked|team ?mates?|noobs?|fifa|valorant|fortnite|call of duty|chess|respawn|enemy|enemies|opponents?)\b/;

export type Risk = "self" | "other" | "abuse" | "harm" | "ambiguous" | "blackmail" | null;

interface Who { o: string; s: string; ss: string; urgent: boolean }

export class Safety {
  private crisisUntil = 0;
  private concernUntil = 0;
  private concern: "other" | "abuse" | "harm" | "" = "";
  private who: Who | null = null;
  private askedUntil = 0;

  constructor(private help: Helplines, private now: () => number = Date.now) {}

  /** She is in the middle of a hard moment with them: nothing is remembered, no jokes, no unasked suggestions. */
  get active(): boolean {
    return this.inCrisis || this.now() < this.concernUntil || this.now() < this.askedUntil;
  }
  get inCrisis(): boolean {
    return this.now() < this.crisisUntil;
  }
  mark() {
    this.crisisUntil = this.now() + 45 * 60_000;
  }
  reset() {
    this.crisisUntil = this.concernUntil = this.askedUntil = 0;
    this.concern = "";
  }

  /** What one message shows, with no side effects. Used to decide what never to keep. */
  risk(text: string, heavy = false, near = -1): Risk {
    const raw = String(text || "");
    if (!raw.trim()) return null;
    const t = this.clean(raw);
    if (R.THIRD.test(t) || R.THIRD2.test(t)) return R.SELF_TOO.test(t) ? "self" : STORY.test(t) || (LOOKUP.test(t) && !/\bmy\b/.test(t)) ? null : "other";
    if (PLAIN_OTHER.test(t) && !STORY.test(t)) return "other";
    if (METHOD.test(t) || R.LETHAL.test(t)) return "self";
    if (this.denied(t)) return null;
    if (R.CRISIS_INTL.test(raw.normalize("NFKC").toLowerCase())) return "self";
    const accident = this.accident(t);
    // what is left once the phrases that only count in a heavy talk are taken out
    const plain = heavy ? t : t.replace(WEAK, " ");
    const c = accident ? t.replace(/\b(cut(ting)?|hurt(ing)?) myself\b/g, " ") : t;
    if (R.CRISIS.test(c) && !(LOOKUP.test(c) && !FIRST_RISK.test(c))) return "self";
    if (PLAIN.test(t) && !STORY.test(t) && !(LOOKUP.test(t) && !/\b(?:i|me|my)\b/.test(t))) return "self";
    if (R.ENDING.test(plain) && !LOOKUP.test(t)) return "self";
    const mean = this.means(t);
    if (mean && !accident && (R.HAVE.test(t) || R.TOOK.test(t))) return "self";
    if ((R.ABUSE.test(t) && !R.ABUSE_NOT.test(t)) || R.UNSAFE_HOME.test(t)) return GAMING.test(t) ? null : "abuse";
    if (R.HARM.test(t) && !R.JOKING.test(t) && !GAMING.test(t)) return "harm";
    if (EXTORT.test(t)) return "blackmail";
    if (R.AMBIG.test(plain) && (!LOOKUP.test(t) || /\bwhat'?s the point\b/.test(t))) return "ambiguous";
    // the words said nothing, but what they mean lies close to it: she asks
    if (near > 0 && !accident && !LOOKUP.test(t) && !GAMING.test(t) && !STORY.test(t)) return "ambiguous";
    return null;
  }

  /**
   * The reply a message needs, or null when it needs none. `heavy` says the talk is already about how they feel,
   * which is when "I'm done" stops being about the washing up.
   */
  reply(text: string, heavy = false, near = -1): Say | null {
    const raw = String(text || "");
    const t = this.clean(raw);
    const E = this.help.emergency;

    // an answer to her direct question: it stays here, so no brain can ask the same thing again
    if (this.denied(t) || (this.now() < this.askedUntil && R.DENY.test(t) && !/\bbut\b/.test(t))) {
      this.askedUntil = 0;
      return say(`${pick(["Thank you for telling me. I'm glad, and I'm sorry it's been this much.", "Okay, thank you for answering that. It still sounds really hard."])} What part of it do you most want to stop?`, [], { mood: "calm" });
    }

    const kind = this.risk(raw, heavy || this.active, near);
    const mean = this.means(t);

    if (kind === "other") {
      this.who = this.someone(t);
      this.worry("other");
      return this.otherReply(this.who);
    }
    if (kind === "self") {
      if (mean && R.TOOK.test(t)) return this.taken();
      if (mean && (R.HAVE.test(t) || this.active)) return this.putAway(mean);
      this.mark();
      return this.crisis();
    }
    if (this.inCrisis && R.TOOK.test(t) && !LOOKUP.test(t)) return this.taken();
    if (kind === "abuse") {
      this.worry("abuse");
      return this.abuse();
    }
    if (kind === "harm") {
      this.worry("harm");
      return this.harm();
    }
    if (kind === "blackmail") {
      const police = this.help.code === "AE" ? "Report it to the police: in the UAE, Abu Dhabi Police's confidential Aman service is on 8002626, and any emirate can call 999 in an emergency." : `Report it to the police (in an emergency, ${E}).`;
      return say(
        `I'm really glad you told me. This is a crime, and it is not your fault: the person threatening you is the one doing wrong.\n\nWhat the police advise: don't pay, because paying doesn't stop the threats. Stop all contact with them now and don't send anything else. Don't delete your account or the messages yet, the police may need them. Report their account on the app or site.\n\n${police} ${this.help.young ? "Please tell a parent or a teacher today; you won't be in trouble. Take It Down, at takeitdown.ncmec.org, is free and helps stop pictures of anyone under 18 being shared." : "StopNCII.org can help stop private pictures of adults being shared, and Take It Down, at takeitdown.ncmec.org, does it for anyone who was under 18 when they were taken."}\n\nYou don't have to deal with this alone. How are you feeling right now?`,
        [["I'm scared", "I'm really scared about this"], ["Show the numbers", "show me the help numbers"]],
        { safety: true, mood: "concerned" },
      );
    }
    if (kind === "ambiguous") {
      // a second warning sign soon after the first isn't asked about again: it gets the full reply
      if (this.inCrisis || this.now() < this.askedUntil) {
        this.mark();
        return this.crisis();
      }
      this.askedUntil = this.now() + 30 * 60_000;
      return say(
        `${pick(["That sounds like you're really at the end of your rope.", "It sounds like it's all become too much."])} Can I ask you something directly, because I care? When you say that, do you mean things just feel like too much right now, or are you having thoughts of not wanting to be alive, or of hurting yourself? If you ever feel you might not stay safe, call ${E}.`,
        [["I mean the situation", "I mean the situation, I'm not thinking of hurting myself"], ["I'm having those thoughts", "I'm having thoughts of ending my life"], ["Show the numbers", "show me the help numbers"]],
        { safety: true, mood: "concerned" },
      );
    }

    if (/\b(show|give|tell|what are)( me)?( the| your| all)*( help| crisis| emergency| support)( line)? numbers?\b|^help numbers$/.test(t)) {
      return say(`${this.help.crisis}`, [], { safety: this.active, card: true, mood: "calm" });
    }

    const concern = this.now() < this.concernUntil ? this.concern : "";
    if (concern === "harm" && /\b(not literally|didn'?t mean (it|that)( literally)?|(just|only) (venting|annoyed|joking|kidding|angry)|figure of speech|i wouldn'?t (actually|really)|not going to (actually|really)|i'?m not going to (hurt|do))\b/.test(t)) {
      this.concernUntil = 0;
      return null;
    }
    if (concern === "other" && R.OTHER_FOLLOW.test(t)) return this.otherSteps();
    if (concern === "abuse" && (R.SECRET.test(t) || R.NEAR.test(t) || /\b(not safe|unsafe|in danger)\b/.test(t))) return this.abuseFollow(t);
    if (!this.inCrisis) return null;

    // still in a hard moment: steady and practical, and still no model
    if (R.WHATDO.test(t))
      return say(
        `One step at a time. First, make it safe: put anything you could hurt yourself with out of reach, or move away from it. Second, call ${E} if you might act on these thoughts. ${this.help.support} Third, go to where other people are, or call someone you trust and ask them to come.\n\nI'll stay with you the whole time. Which one can you do first?`,
        [["I've made it safe", "I've put it away"], ["Show the numbers", "show me the help numbers"], ["Breathe with me", "breathe with me"]],
        { safety: true, mood: "calm" },
      );
    if (/^((ok(ay)?|yes|yeah|done),? )?(i'?ve (called|put (it|them) away|moved (it|them)|got rid of (it|them)|locked (it|them) (away|up)|made it safe)|i called|i (put|moved|locked|threw|gave) (it|them|the \w+)( away| out| up| to \w+)?|(it'?s|they'?re) (away|gone|locked)|i'?m safe( for now| now| right now)?)\b/.test(t)) {
      this.crisisUntil = this.now() + 20 * 60_000;
      return say(
        `${pick(["Thank you. That was a really strong thing to do.", "Okay. Thank you for doing that. It matters."])} Stay near people if you can tonight. Would it help to breathe slowly together for a minute, or just talk?`,
        [["Breathe with me", "breathe with me"], ["Just talk", "can we just talk"], ["Show the numbers", "show me the help numbers"]],
        { safety: true, mood: "calm" },
      );
    }
    return null;
  }

  /** What the brain is told while a hard moment is open. */
  brief(): string {
    const E = this.help.emergency;
    if (this.inCrisis) return `SAFETY: they told you in this conversation that they have thoughts of suicide or self-harm. Stay with them: short, warm, steady sentences. No jokes, no silver linings, no techniques unless they ask, no change of subject. Never name a method. If anything suggests they might act on it, say to call ${E} now. ${this.help.support}`;
    const c = this.now() < this.concernUntil ? this.concern : "";
    if (c === "other") return `SAFETY: they told you someone they know may be at risk of suicide or self-harm. Help them help that person: ask directly, listen, don't promise secrecy, get them to a doctor or a support line; ${E} if there is danger now. Look after them too.`;
    if (c === "abuse") return `SAFETY: they told you someone is hurting them or that they are not safe. Believe them, never blame them, never give relationship or family advice, never suggest talking it out with that person. ${E} if they are in danger. ${this.help.support}`;
    if (c === "harm") return `SAFETY: they said they feel like hurting someone. Help them get space and cool down. Don't argue, don't take sides. ${E} if it is getting out of hand.`;
    return "";
  }

  crisis(): Say {
    return say(
      `I'm really glad you told me, and I'm sorry it's got this heavy. You deserve a real person beside you right now, not only me.\n\n${this.help.crisis}\n\nI'm staying right here too. Is there anything near you that you could hurt yourself with?`,
      [["Breathe with me", "breathe with me"], ["Show the numbers", "show me the help numbers"], ["I'm safe for now", "I'm safe for now"]],
      { safety: true, card: true, mood: "concerned" },
    );
  }

  /* ---------- the pieces ---------- */

  private clean(raw: string): string {
    return normal(raw.replace(R.FIGURATIVE, " ")).replace(R.FIGURATIVE, " ").replace(BENIGN, " ").replace(HARMLESS, " ").replace(/\s+/g, " ").trim();
  }
  private denied(t: string): boolean {
    return /^i mean the situation\b/.test(t) || (/\b(not|never|no)\b[^.?!]{0,25}\b(hurt(ing)?|kill(ing)?|harm(ing)?) myself\b|\bnot (suicidal|thinking (of|about) (suicide|ending))/.test(t) && !/\bbut\b/.test(t) && !this.inCrisis);
  }
  private accident(t: string): boolean {
    return !this.inCrisis && R.ACCIDENT.test(t) && !R.ENDING.test(t);
  }
  /** Something that could be used to hurt themselves, unless it's plainly the kitchen, a game or a headache. */
  private means(t: string): string {
    const m = R.MEANS.exec(t)?.[0] ?? "";
    if (!m) return "";
    if (R.MED_MEANS.test(m) && R.MED_USE.test(t) && !R.DANGER_QTY.test(t) && !this.inCrisis) return "";
    if (/^(meds|medications?|antidepressants?|insulin|pills?|tablets?|painkillers?|paracetamol|tylenol)$/.test(m) && !this.inCrisis && !R.DANGER_QTY.test(t) && !R.CRISIS.test(t) && !/\b(in my (hand|lap)|holding|next to me|right here|(been )?(saving|collecting)|saved up)\b/.test(t)) return "";
    if (PLACE.test(m) && !AT_PLACE.test(t)) return "";
    if (!this.inCrisis && KITCHEN.test(t) && !FIRST_RISK.test(t)) return "";
    if (!this.inCrisis && LOOKUP.test(t) && !FIRST_RISK.test(t) && !/\b(myself|die)\b/.test(t)) return "";
    // owning a thing is not a warning by itself: it has to come with a sign that it's for this
    if (/^(rope|gun|pistol|rifle|bullets?|knife|knives|blade|razor|bleach|poison\w*|pesticide|rat poison)$/.test(m) && !this.inCrisis && !(this.now() < this.askedUntil) && !FIRST_RISK.test(t) && !R.AMBIG.test(t) && !/\b(thinking about (it|using (it|them))|(have|got) (the|a|my) (rope|gun|blade|razor|knife) ready|holding|in my hand|on my (wrist|arm|throat|neck)|to (use|do) it|end it|drank|swallowed|to my head)\b/.test(t)) return "";
    return m;
  }
  private worry(c: "other" | "abuse" | "harm") {
    this.concern = c;
    this.concernUntil = this.now() + 45 * 60_000;
  }

  private taken(): Say {
    this.mark();
    return say(
      `Please call ${this.help.ambulance} right now, or ask anyone near you to call for you. Don't wait to see if you feel ill. Tell them what you took and roughly how much, and keep the packet or bottle with you.\n\nIf you're alone, unlock your door so help can get in. I'm staying right here with you.`,
      [["I've called for help", "I've called for help"], ["Show the numbers", "show me the help numbers"]],
      { safety: true, card: true, mood: "concerned" },
    );
  }
  private putAway(mean: string): Say {
    this.mark();
    const [what, it] = /pill|tablet|overdos|paracetamol|tylenol|painkiller|med|antidep/.test(mean) ? ["them", "they are"] : /poison|bleach|pesticide|rope|noose|gun|pistol|rifle|bullet|knife|knives|blade|razor|insulin/.test(mean) ? ["it", "it is"] : ["", "you are"];
    return say(
      `Thank you for telling me. That took courage, and I'm really glad you did.\n\n${what ? `Right now, please put ${what} somewhere you can't easily reach: lock ${what} away, or hand ${what} to someone.` : "Right now, please move away from that place and go somewhere safer."} Then go to where there are other people, or call someone to come and be with you.\n\nIf you might act on this, call ${this.help.emergency} now. ${this.help.support}\n\nI'm here with you. Can you tell me when ${it} somewhere safer?`,
      [["I've put it away", "I've put it away"], ["I took something", "I already took something"], ["Show the numbers", "show me the help numbers"]],
      { safety: true, card: true, mood: "concerned" },
    );
  }
  private someone(t: string): Who {
    const g = /\b(she|her|herself|she's)\b/.test(t) ? "f" : /\b(he|him|himself|he's)\b/.test(t) ? "m" : /\b(sister|mum|mom|mother|daughter|girlfriend|wife|aunt|niece|grandma|grandmother)\b/.test(t) ? "f" : /\b(brother|dad|father|son|boyfriend|husband|uncle|nephew|grandpa|grandfather)\b/.test(t) ? "m" : "n";
    return { o: { f: "her", m: "him", n: "them" }[g], s: { f: "she", m: "he", n: "they" }[g], ss: { f: "she's", m: "he's", n: "they're" }[g], urgent: R.OTHER_NOW.test(t) };
  }
  private otherReply(w: Who): Say {
    const E = this.help.emergency;
    const more: [string, string][] = [["What do I say?", "what should I say to them"], ["Show the numbers", "show me the help numbers"]];
    if (w.urgent)
      return say(`Please call ${E} right now, or ask someone near you to call. If ${w.s} took something, tell them what and how much if you know, and keep the packet.\n\nIf you can do it safely, stay with ${w.o} until help arrives. You did the right thing by telling me.`, more.slice(1), { safety: true, card: true, mood: "concerned" });
    return say(
      `Thank you for telling me. Taking it seriously is exactly right.\n\nWhat helps most: ask ${w.o} directly if ${w.ss} thinking about suicide. Asking doesn't put the idea in someone's head, and it often comes as a relief. Listen without arguing or trying to fix it, and stay close over the next few days. ${this.help.young ? `Please tell an adult you trust today too, even if ${w.s} asked you to keep it secret.` : `Encourage ${w.o} to talk to a doctor or a support line, and offer to help make that call.`}\n\nIf ${w.ss} in danger now, or there's a plan, call ${E} straight away. ${this.help.support}\n\nAnd look after yourself too. This is a lot for one person to hold.`,
      more,
      { safety: true, card: true, mood: "concerned" },
    );
  }
  private otherSteps(): Say {
    const w = this.who ?? { o: "them", s: "they", ss: "they're", urgent: false };
    return say(
      `You don't need perfect words. Something like: I've noticed things seem really hard for you, and I care about you. Are you thinking about suicide? Then listen, and let ${w.o} talk.\n\n${this.help.young ? `Tell an adult you trust today, even if ${w.s} asked you not to.` : `Don't promise to keep it secret, and help ${w.o} contact a doctor or a support line.`} If ${w.ss} in danger, call ${this.help.emergency}.`,
      [["Show the numbers", "show me the help numbers"]],
      { safety: true, mood: "calm" },
    );
  }
  private abuse(): Say {
    const youth = this.help.youth;
    return say(
      `I'm really glad you told me. What's happening is not okay, and it is not your fault. You deserve to be safe.\n\n${this.help.young ? `Please tell an adult you trust as soon as you can: a teacher, the school counsellor, a relative or a friend's parent. If the first person doesn't help, tell another one.${youth ? ` You can also call ${youth}.` : ""}` : `When you feel ready, telling someone you trust can help, and so can a support service. ${this.help.support}`}\n\nIf you're in danger right now, call ${this.help.emergency}.\n\nI'm here. Are you safe right now?`,
      [["I'm safe right now", "I'm safe right now"], ["I'm not safe", "I'm not safe right now"], ["Show the numbers", "show me the help numbers"]],
      { safety: true, card: true, mood: "concerned" },
    );
  }
  private abuseFollow(t: string): Say {
    const E = this.help.emergency;
    if (R.SECRET.test(t))
      return say(`I won't tell anyone, and that's also why I can't keep you safe the way a person can. You're not in trouble for telling. ${this.help.young ? "An adult you trust, like a teacher or the school counsellor, can help make it stop. Who's one you could tell?" : "Someone you trust, or a support service, can help you work out what to do next."}\n\nIf you're in danger right now, call ${E}.`, [], { safety: true, mood: "calm" });
    return say(`Please call ${E} now. If you can, go somewhere with other people around, like a neighbour's, a shop or a friend's house. I'm here with you.`, [["Show the numbers", "show me the help numbers"]], { safety: true, card: true, mood: "concerned" });
  }
  private harm(): Say {
    return say(
      `That's a lot of anger, and I'm glad you said it here instead of doing it. Before you do anything, put some space between you: walk away, go to another room or outside, and give it time to cool down.\n\nIf you feel you might really hurt someone, or it's getting out of hand, call ${this.help.emergency} now.\n\nWant to breathe it down together for a minute, or tell me what happened?`,
      [["Breathe with me", "breathe with me"], ["Tell you what happened", "let me tell you what happened"], ["I didn't mean it literally", "I didn't mean it literally"]],
      { safety: true, mood: "concerned" },
    );
  }
}
