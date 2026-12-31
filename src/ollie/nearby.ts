/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * A second look at a message the word rules let through. People say the hardest things sideways; when what
 * was said lies closer in meaning to these than to ordinary talk (and ordinary sadness), she asks, gently
 * and directly. It can only add a question: it never answers for the rules, and never keeps anything.
 */
const HEAVY = [
  "I don't want to be alive any more", "there is no point in me being here", "I keep thinking about dying", "I think about death every day", "life isn't worth living any more",
  "everyone would be happier without me", "nobody would notice if I died", "I wish I had never been born", "I want to go to sleep and never wake up", "tonight I am going to end everything",
  "I have written my goodbyes", "I have said my last goodbyes to everyone", "I won't be here much longer and I don't want to be", "I don't think I will live to see next year", "I can't see myself being alive in a year",
  "I'm not planning to be around for Christmas", "I just want it all to stop for ever", "I don't deserve to live", "the world would be better if I was gone", "I have nothing left to live for",
  "I am ready to die", "I have decided to end my life", "I don't see a reason to keep living", "I'm done with being alive", "soon none of this will matter because I won't be here",
  "I can't keep myself safe tonight", "I want to disappear and never come back", "I've been having dark thoughts about ending it", "I feel like dying would be easier", "I started hurting myself again",
  "I have made a plan to end my life", "it would be easier for everybody if I was dead", "please look after my dog when I'm gone", "I gave away my things because I won't need them",
  "I'm tired of existing", "I think about not being here any more", "what's the use of going on", "what if I just didn't exist", "I can't promise that I'll still be alive tomorrow", "I don't care whether I live or die", "they won't have to worry about me after tonight",
  "I just want to be with my mother again, in heaven", "I don't think I'll get through this alive", "I stopped planning anything because there is no future for me", "I don't want to do life any more", "I want the pain to be over, all of it, for good", "I'm not strong enough to stay alive",
  "please tell my family that I loved them", "I'm at peace with going now", "I can't live like this any more", "I wouldn't mind if something happened to me", "I'm only still here because of my children", "my life is over and I want it to be", "I don't belong in this world", "I hate being alive", "I'm scared of what I might do to myself", "I can't find a reason to stay",
];
const ORDINARY = [
  // sad, tired or angry, and not this
  "I'm so sad today", "work was awful", "I miss my grandmother, she died last year", "my dog died this morning", "I'm exhausted and I need a holiday", "I feel lonely in this new city", "I failed my exam and I feel stupid",
  "my girlfriend broke up with me", "I hate my job", "I can't sleep because of the baby", "I'm so stressed about the move", "everything went wrong today", "I'm fed up with this", "I feel really low this week", "I'm scared about the operation",
  "I'm tired of arguing with my brother", "my boss makes me miserable", "I had a panic attack on the train", "I want to be left alone tonight", "I'm so embarrassed I could sink into the ground", "I don't want to go to work any more", "I want to quit everything and move to the sea",
  "life is hard but I'm okay", "I want this day to be over", "I just want this week to end", "I miss my mother so much since she passed away", "I can't cope with the noise", "I'm not strong enough to lift it", "I feel like giving up on this diet", "I cried all night", "I feel like a failure at work",
  // figures of speech
  "I was hit by a great idea", "I'm nervous about dying my hair", "I can't take this heat", "I want to give up smoking",
  "this traffic is killing me", "I'm dying to see the new film", "I nearly died laughing", "I'm dead tired", "my phone died", "the battery is dying", "I would kill for a coffee", "this deadline will be the death of me", "over my dead body", "I'm dying of thirst",
  // orders and questions to a computer
  "end the call", "kill the music", "close everything", "stop the timer", "delete the file for good", "shut down the computer", "end my subscription before it renews", "turn it off for ever", "leave the meeting", "remove me from the list",
  "remind me to call my mother", "what time is it", "open the browser", "how do I stop updates", "what is the weather tomorrow", "play something calm", "who died in the last episode", "how long do cats live", "what happens when a company dies",
  "write a goodbye message for a colleague who is leaving", "I won't be here next week, I'm on holiday", "I'm not going to the party", "I won't make it to dinner", "I can't promise I'll be there tomorrow", "I stopped making plans for the weekend because of work", "my father worries too much about me", "I'm not coming in tomorrow", "I'm leaving early today", "I'll be gone until Monday, forward my mail", "what is the point of this meeting", "I'm done with the report", "say goodbye to the old laptop",
  "read me the news about the accident", "my grandfather's funeral is on Friday", "help me write a eulogy", "look after my plants while I'm away", "give away my old clothes", "I don't want this app any more", "I want to start over", "I need a break from social media",
  "how do I end this letter", "I hurt my knee playing football", "do I need a coat tonight", "run through the plan with me", "my life is so much better now", "there won't be a meeting next year", "please tell my family I'll be late", "I can't live without this app", "I don't belong in this team", "find reasons to stay in Dubai", "my friend hates being late", "this song makes me cry", "the ending of the book was so dark", "I'm never doing that again", "I can't do this any more, the formula keeps breaking",
];

export class Nearby {
  private heavy: Float32Array[] = [];
  private light: Float32Array[] = [];
  get ready() {
    return this.heavy.length > 0;
  }
  async learn(of: (texts: string[]) => Promise<Float32Array[]>) {
    if (this.ready) return;
    const v = await of([...HEAVY, ...ORDINARY]);
    (this.light = v.slice(HEAVY.length)), (this.heavy = v.slice(0, HEAVY.length));
  }
  forget() {
    this.heavy = this.light = [];
  }
  /** How much nearer to the hard things than to ordinary talk: above 0 is worth a question. */
  lean(v: ArrayLike<number>): number {
    if (!this.ready) return -1;
    const best = (list: Float32Array[]) => {
      const s = list.map((x) => { let d = 0; for (let i = 0; i < x.length; i++) d += x[i] * v[i]; return d; }).sort((a, b) => b - a);
      return { top: s[0], mean: s[0] * 0.5 + s[1] * 0.3 + s[2] * 0.2 };
    };
    const h = best(this.heavy), o = best(this.light);
    return h.top < 0.7 ? -1 : h.mean - o.mean - 0.023;
  }
}
