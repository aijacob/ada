/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/** Small games to play by voice, and things to ask for: a riddle, a story, a calm scene, a pep talk, a journal prompt. */
import type { Journal } from "./journal.js";
import { AFFIRM, CALM_SCENES, CHECKQ, EMOJI_WORDS, HUNT, JOURNAL_PROMPTS, KIND, PEP, RATHER, RIDDLES, SEA_WORDS, STORIES, TRIVIA, TTL, WORD_ASSOC } from "./play-data.js";
import { numberIn } from "./session.js";
import { cap, clip, pick, say, type Say } from "./types.js";

type Game =
  | { k: "rps"; you: number; me: number }
  | { k: "hangman"; word: string; got: Set<string>; miss: string[]; lives: number }
  | { k: "lie"; items: string[]; lie: number }
  | { k: "emoji"; cur: [string, string]; score: number }
  | { k: "number"; n: number; tries: number }
  | { k: "words"; n: number }
  | { k: "trivia"; q: [string, string[], number]; right: number; asked: number }
  | { k: "riddle"; answer: string; tries: number }
  | { k: "rather"; pair: [string, string] }
  | { k: "story"; lines: string[]; n: number }
  | { k: "hunt"; i: number; found: string[] };

const RPS = ["rock", "paper", "scissors"];
const STOP = /^(stop|quit|end|enough|exit|cancel|i'?m done|no more)( (the |this )?(game|playing|it))?$/;
export const GAMES: [string, string][] = [["Rock paper scissors", "rock paper scissors"], ["Hangman", "hangman"], ["Two truths and a lie", "two truths and a lie"], ["Trivia", "trivia"], ["Riddle", "tell me a riddle"], ["Guess the number", "guess the number"], ["Word association", "word association"], ["Would you rather", "would you rather"], ["Write a story together", "story together"], ["Colour hunt", "colour hunt"], ["Emoji words", "emoji words"]];
const letters = (w: string, got: Set<string>) => w.split("").map((c) => (got.has(c) ? c : "blank")).join(", ");
const plain = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/^(?:(?:hey |ok |okay )?ada[,\s]+)/, "").replace(/[.!?]+$/, "").trim();
const same = (a: string, b: string) => a.toLowerCase().replace(/^(a|an|the)\s+/, "").replace(/[^a-z0-9]/g, "") === b.toLowerCase().replace(/^(a|an|the)\s+/, "").replace(/[^a-z0-9]/g, "");

export class Play {
  private g: Game | null = null;
  private at = 0;
  constructor(private journal: Journal) {}
  get active(): boolean {
    return !!this.g && Date.now() - this.at < 15 * 60_000;
  }
  stop() {
    this.g = null;
  }

  start(text: string): Say | null {
    const t = plain(text).replace(/^(?:let'?s |can we |could we |i want to |shall we )?(?:play|do|start|have) (?:a (?:game|round) of |some |a |an )?/, "");
    this.at = Date.now();
    if (/^(rock ?paper ?scissors|rps)$/.test(t)) {
      this.g = { k: "rps", you: 0, me: 0 };
      return say("Rock paper scissors, first to three. Ready? Rock, paper, scissors... go!", RPS.map((r) => [cap(r), r]), { mood: "playful" });
    }
    if (/^(hang ?man|guess the word)$/.test(t)) {
      const word = pick(SEA_WORDS);
      this.g = { k: "hangman", word, got: new Set(), miss: [], lives: 6 };
      return say(`I'm thinking of a word from the sea, with ${word.length} letters. Say a letter, or the whole word. You have six misses.`, [["Give up", "stop the game"]], { mood: "playful" });
    }
    if (/^(two truths( and (a|one) lie)?|truths and a lie)$/.test(t)) return this.lie();
    if (/^emoji (words?|game|puzzle)$/.test(t)) {
      this.g = { k: "emoji", cur: pick(EMOJI_WORDS), score: 0 };
      return say(`Put the two pictures together to make one word: ${this.g.cur[0]}`, [["Hint", "hint"], ["Stop", "stop the game"]], { mood: "playful" });
    }
    if (/^guess (the|a|my) number$/.test(t)) {
      this.g = { k: "number", n: 1 + Math.floor(Math.random() * 100), tries: 0 };
      return say("I'm thinking of a number from 1 to 100. What's your first guess?", [], { mood: "playful" });
    }
    if (/^word association$/.test(t)) {
      this.g = { k: "words", n: 0 };
      return say("I say a word, you say the first thing that comes to mind. Sea.", [["Stop", "stop the game"]], { mood: "playful" });
    }
    if (/^(trivia|quiz( me)?|ask me trivia)$/.test(t)) return this.trivia(0, 0);
    if (/^(?:(?:tell|give|ask) me )?(?:a |another )?riddle$/.test(t)) {
      const r = pick(RIDDLES);
      this.g = { k: "riddle", answer: r[1], tries: 0 };
      return say(r[0], [["Tell me", "tell me the answer"]], { mood: "playful" });
    }
    if (/^would you rather$/.test(t)) {
      const p = pick(RATHER);
      this.g = { k: "rather", pair: p };
      return say(`Would you rather ${p[0]}, or ${p[1]}?`, [[cap(p[0]), p[0]], [cap(p[1]), p[1]]], { mood: "playful" });
    }
    if (/^((write|tell|make|build) (a )?)?story together$|^write a story with me$/.test(t)) {
      const s = "One windy evening, someone found a bottle on the beach with a note inside, and the note had their own name on it.";
      this.g = { k: "story", lines: [s], n: 0 };
      return say(`Let's write one together, a line each. I'll start. ${s} Your turn: what happens next?`, [["End the story", "stop the game"]], { mood: "playful" });
    }
    if (/^(colou?r|scavenger|mindful) hunt$|^i spy$/.test(t)) {
      this.g = { k: "hunt", i: 0, found: [] };
      return say(`A slow one. Look around you and find ${HUNT[0]}. Tell me what it is.`, [["Stop", "stop the game"]], { mood: "calm" });
    }
    this.g = null;
    if (/^(a )?(chat |voice )?games?( with me)?$|^play with me$|^(what|which) games (do you (know|have)|can we play)$|^i'?m bored$/.test(plain(text).replace(/^let'?s play /, ""))) return say("We could play rock paper scissors, hangman, trivia, two truths and a lie, guess the number, word association, or write a story together. Pick one.", GAMES.slice(0, 8), { mood: "playful" });
    return this.extra(plain(text));
  }

  /** Things to ask for that aren't a game. */
  private extra(t: string): Say | null {
    if (/^(?:tell me |say |give me |i need )?(?:something (?:calming|relaxing|soothing)|a calm(?:ing)? scene|take me somewhere (?:calm|nice|quiet))$/.test(t)) return say(`${pick(CALM_SCENES)} Stay as long as you like.`, [["Another", "something calming"], ["Breathe with me", "breathe with me"]], { mood: "calm" });
    if (/^(?:give me |i need )?(?:a )?pep talk$|^(motivate me|i need motivation|give me strength)$/.test(t)) return say(pick(PEP), [["Think it through", "problem solving"]], { mood: "joy" });
    if (/^(?:give me |tell me )?(?:an? |another )?affirmation$|^say something (nice|kind)( to me)?$/.test(t)) return say(pick(AFFIRM), [], { mood: "calm" });
    if (/^(?:give me )?(?:a |an )?(kindness idea|kind thing to do|idea to be kind)$/.test(t)) return say(pick(KIND));
    if (/^(?:tell me )?(?:a |another )?(?:calm |bedtime |short |little )?story$/.test(t)) return say(pick(STORIES), [["Another story", "tell me a story"]], { mood: "calm" });
    if (/^(?:give me )?(?:a |another )?journal(?:ing)? prompt$|^(something|what should i|what can i) (to )?(write|journal)( about)?$/.test(t)) return say(`${pick(JOURNAL_PROMPTS)} When you're ready, say: journal, and then your answer.`, [["Another prompt", "journal prompt"]]);
    if (/^(ask me (a question|something)|question of the day)$/.test(t)) return say(pick(CHECKQ), [], { mood: "calm" });
    return null;
  }

  answer(text: string, brain: boolean): Say | null {
    if (!this.active || !this.g) return null;
    this.at = Date.now();
    const g = this.g;
    const t = plain(text);
    if (STOP.test(t) || (t === "give up" && g.k !== "riddle")) {
      this.g = null;
      const bye = g.k === "hangman" ? `The word was ${g.word.toLowerCase()}. ` : g.k === "emoji" ? `It was ${g.cur[1]}. ` : g.k === "number" ? `It was ${g.n}. ` : "";
      return say(`${bye}Good game.`, [], { mood: "playful" });
    }
    const again = (label: string, s: string): [string, string][] => [[label, s], ["Another game", "play a game"]];
    switch (g.k) {
      case "rps": {
        const you = RPS.find((r) => t.includes(r));
        if (!you) return null;
        const me = pick(RPS);
        const won = you === me ? 0 : (you === "rock" && me === "scissors") || (you === "paper" && me === "rock") || (you === "scissors" && me === "paper") ? 1 : -1;
        if (won > 0) g.you++;
        else if (won < 0) g.me++;
        const line = `${cap(you)} against ${me}. ${won === 0 ? "A tie!" : won > 0 ? pick(["You win that one!", "Got me!"]) : pick(["Mine!", "I win this round."])} You ${g.you}, me ${g.me}.`;
        if (g.you < 3 && g.me < 3) return say(line, RPS.map((r) => [cap(r), r]), { mood: "playful" });
        this.g = null;
        return say(`${line} ${g.you >= 3 ? "You win the match!" : "That's the match to me. Rematch?"}`, again("Rematch", "rock paper scissors"), { mood: "joy" });
      }
      case "hangman": {
        const guess = t.replace(/^(the )?letter /, "").replace(/^is it /, "").replace(/^(a|an) (?=\w$)/, "").replace(/[^a-z]/g, "").toUpperCase();
        if (!guess) return say("Say a letter, or guess the whole word.");
        if (guess.length > 1 && guess !== g.word) g.lives--;
        else if (guess.length === 1 && (g.got.has(guess) || g.miss.includes(guess))) return say(`You've tried ${guess}. So far: ${letters(g.word, g.got)}.`);
        else if (guess.length === 1 && g.word.includes(guess)) g.got.add(guess);
        else if (guess.length === 1) g.miss.push(guess), g.lives--;
        if (guess === g.word || g.word.split("").every((c) => g.got.has(c))) {
          this.g = null;
          return say(`Yes, ${g.word.toLowerCase()}! You got it.`, again("Play again", "hangman"), { mood: "joy" });
        }
        if (g.lives <= 0) {
          this.g = null;
          return say(`That was the last one. The word was ${g.word.toLowerCase()}. So close.`, again("Play again", "hangman"));
        }
        return say(`${guess.length === 1 ? (g.got.has(guess) ? `Yes, there's ${guess}.` : `No ${guess}.`) : "Not that word."} So far: ${letters(g.word, g.got)}. ${g.lives} ${g.lives === 1 ? "miss" : "misses"} left.`, [], { mood: "playful" });
      }
      case "lie": {
        const n = numberIn(t) ?? (/first/.test(t) ? 1 : /second/.test(t) ? 2 : /third|last/.test(t) ? 3 : null);
        if (n === null || n < 1 || n > 3) return say("Which one's the lie: one, two or three?", [["1", "1"], ["2", "2"], ["3", "3"]]);
        this.g = null;
        return say(`${n - 1 === g.lie ? "Correct!" : "Not that one."} The lie was: ${g.items[g.lie]}`, again("Another round", "two truths and a lie"), { mood: n - 1 === g.lie ? "joy" : "playful" });
      }
      case "emoji": {
        if (/hint/.test(t)) return say(`It starts with ${g.cur[1][0].toUpperCase()} and has ${g.cur[1].length} letters.`);
        const right = same(t, g.cur[1]);
        if (!right && !/reveal|tell me|answer|don'?t know/.test(t)) return say(`${pick(["Not quite.", "Close, but no."])} ${g.cur[0]}`, [["Hint", "hint"], ["Tell me", "tell me the answer"]]);
        const was = g.cur[1];
        if (right) g.score++;
        g.cur = pick(EMOJI_WORDS.filter((e) => e[1] !== was));
        return say(`${right ? `Yes, ${was}! That's ${g.score}.` : `It was ${was}.`} Next: ${g.cur[0]}`, [["Hint", "hint"], ["Stop", "stop the game"]], { mood: "playful" });
      }
      case "number": {
        const n = Number(/\d{1,3}/.exec(t)?.[0] ?? numberIn(t) ?? NaN);
        if (Number.isNaN(n)) return null;
        g.tries++;
        if (n === g.n) {
          this.g = null;
          return say(`That's it, ${n}, in ${g.tries} ${g.tries === 1 ? "guess" : "guesses"}!`, again("Again", "guess the number"), { mood: "joy" });
        }
        return say(n < g.n ? "Higher." : "Lower.", [], { mood: "playful" });
      }
      case "words": {
        const w = t.split(/\s+/).pop()!.replace(/[^a-z]/g, "");
        g.n++;
        const next = WORD_ASSOC[w] ?? pick(Object.keys(WORD_ASSOC));
        if (g.n >= 8) {
          this.g = null;
          return say(`${cap(next)}. That's eight, and your head is somewhere nicer than it was. Good round.`, again("Again", "word association"));
        }
        return say(`${cap(next)}.`, [], { mood: "playful" });
      }
      case "trivia": {
        const [, options, right] = g.q;
        const n = numberIn(t);
        const i = options.findIndex((o) => t.includes(o.toLowerCase()));
        const chosen = i >= 0 ? i : n !== null && n >= 1 && n <= 3 ? n - 1 : -1;
        if (chosen < 0) return say(`Is it ${options.slice(0, -1).join(", ")} or ${options[options.length - 1]}?`, options.map((o) => [o, o]));
        const ok = chosen === right;
        if (g.asked >= 5) {
          this.g = null;
          return say(`${ok ? "Right!" : `It's ${options[right]}.`} That's ${g.right + (ok ? 1 : 0)} out of 5.`, again("Again", "trivia"), { mood: "joy" });
        }
        const next = this.trivia(g.right + (ok ? 1 : 0), g.asked);
        return { ...next, text: `${ok ? "Right!" : `It's ${options[right]}.`} ${next.text}` };
      }
      case "riddle": {
        const core = g.answer.replace(/\..*$/, "");
        const right = t.replace(/^(is it |it'?s |a |an |the )+/, "").length > 1 && plain(core).replace(/^(a|an|the) /, "").includes(t.replace(/^(is it |it'?s |a |an |the )+/, ""));
        g.tries++;
        if (right || g.tries >= 3 || /(tell me|give up|answer|don'?t know|no idea)/.test(t)) {
          this.g = null;
          return say(right ? `Yes! ${g.answer}` : g.answer, [["Another riddle", "tell me a riddle"]], { mood: right ? "joy" : "playful" });
        }
        return say("Not that. Another guess?", [["Tell me", "tell me the answer"]], { mood: "playful" });
      }
      case "rather":
        this.g = null;
        return brain ? { text: "", pass: `GAME, would you rather ${g.pair[0]} or ${g.pair[1]}. They just answered. React to their choice, say which you'd pick and a playful reason, in two short sentences.` } : say(`Good choice. I'd rather ${/\b(first|former|1|one)\b/.test(t) || t.includes(g.pair[0].split(" ").slice(-1)[0]) ? g.pair[1] : g.pair[0]}, mostly to be difficult.`, [["Another", "would you rather"]], { mood: "playful" });
      case "story": {
        g.lines.push(`${clip(text, 220)}.`);
        g.n++;
        if (g.n >= 5) {
          const all = [...g.lines, "And that's how it was, whatever anyone says about it later. The end."].join(" ");
          this.g = null;
          this.journal.note("A story we wrote", all);
          return say("And that's how it was, whatever anyone says about it later. The end. I've kept our story in your journal.", [["New story", "story together"]], { mood: "joy" });
        }
        if (brain) return { text: "", pass: `GAME, writing a story together, one line each. The story so far: ${g.lines.join(" ")} Add exactly one vivid sentence that follows from theirs, then hand it back with a short "Your turn."` };
        const mid = pick(["Just then, the lights went out along the whole street.", "But someone had been there before them, and had left a key.", "An old woman on the next bench laughed as if she'd been expecting it.", "Nobody in town had ever seen anything like it."]);
        g.lines.push(mid);
        return say(`${mid} Your turn.`, [["End the story", "stop the game"]], { mood: "playful" });
      }
      case "hunt":
        g.found.push(clip(text, 40));
        g.i++;
        if (g.i < HUNT.length) return say(`${pick(["Lovely.", "Good find.", "Nice."])} Now look around slowly and find ${HUNT[g.i]}.`, [], { mood: "calm" });
        this.g = null;
        return say("That's all of them. You just took a slow look at the place you're in, which is most of what grounding is. Feeling a bit more here?", [["Yes, calmer", "I feel calmer"]], { mood: "calm" });
    }
  }

  private lie(): Say {
    const set = pick(TTL);
    const order = [0, 1, 2].sort(() => Math.random() - 0.5);
    const items = order.map((i) => set[i]);
    this.g = { k: "lie", items, lie: order.indexOf(2) };
    return say(`Which one is the lie? One: ${items[0]} Two: ${items[1]} Three: ${items[2]}`, [["1", "1"], ["2", "2"], ["3", "3"]], { mood: "playful" });
  }
  private trivia(right: number, asked: number): Say {
    const q = pick(TRIVIA);
    this.g = { k: "trivia", q, right, asked: asked + 1 };
    return say(`${q[0]} ${q[1].slice(0, -1).join(", ")}, or ${q[1][q[1].length - 1]}?`, q[1].map((o) => [o, o]), { mood: "playful" });
  }
}
