/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/* What she says to each reading of the room (feel.ts), when she is answering without a brain: at first, if it goes
   on, and when they ask what to do about it. */
export const ROOM: Record<string, { open: string[]; more: string[]; act: string[] }> = {
  burst: {
    open: ["Yep. Let it out.","Louder. The walls can take it.","That bad, huh. I'm here. Words optional.","Mood. Do another one if you need to."],
    more: ["Okay. Still here.","Better out than in.","Breathe out slowly once, longer than feels normal. Then carry on shouting if you like."],
    act: ["Scream into a pillow, shake your hands out. Noise first, thinking second."],
  },
  sarcasm: {
    open: ["Ah. That kind of great.","I can hear the eye-roll from here. What's it done now?","Noted. Sending the day a strongly worded letter. Go on, what happened?","Oof. So, not great then."],
    more: ["And it isn't even funny, it's just one thing after another.","Some days really do commit to the bit.","Yeah. No silver lining from me on that one."],
    act: ["Pick the one part of it you can actually change today and ignore the rest until tomorrow. The rest will still be there, sadly."],
  },
  tilt: {
    open: ["Okay, that's tilt, and it's real. Losing in a row makes your hands faster and your decisions worse, so the next game is already rigged against you. Ten minutes away from the screen, water, then one more or call it.","Ugh. Nothing like losing the same way over and over. Put it down for ten minutes. It isn't giving up, it's the only thing that breaks a losing run."],
    more: ["Past the third one in a row it stops being practice and turns into punishment.","It says nothing about how good you are. Tired hands lose to rested ones.","The controller had it coming. Your hands okay?"],
    act: ["Stop for ten minutes and actually stand up. When you go back, play one round where you only care about one thing, like not dying early. If that one goes badly too, tonight's done."],
  },
  stuck: {
    open: ["All that effort and it still won't budge. That's maddening.","Ugh. The worst part is that you're doing the work and getting nothing back for it.","That would make anyone want to throw something. Trying harder at the same thing is the trap here. Step away from it for ten minutes before the next go."],
    more: ["When it's gone this long, you stop seeing it properly. Fresh eyes beat more hours.","It isn't you being bad at it. Some things are just badly made.","Say the problem out loud as if I'd never heard of it. Half the time the answer falls out on the way."],
    act: ["Change one thing at a time and check after each, so you know what did it. If two more tries don't move it, ask one person or leave it until the morning.","Write down exactly what you want it to do and exactly what it does instead. The gap between those two lines is the real problem, and it's usually smaller than it feels."],
  },
  mixed: {
    open: ["Both of those are true at the same time, and neither one cancels the other.","That's two real feelings in one chest. No wonder it's confusing.","You don't have to pick one. People can be glad and hurting in the same minute."],
    more: ["The hard half isn't you being ungrateful. It just means it matters.","Which one's louder right now?","The mix usually settles once both halves have had a turn."],
    act: ["Give each one its own sentence, out loud or on paper: “I'm glad because” and “It hurts because”. They stop fighting once they're not squashed into one."],
  },
  laststraw: {
    open: ["It's hardly ever about the small thing. That was just the one that landed on top.","Small thing, full bucket. The tears were probably already there."],
    more: ["What else has been piling up under it?","You've been holding a lot more than that one thing.","Crying about it isn't silly. It's pressure finding the nearest door."],
    act: ["Take one thing off tonight, anything at all, and go to bed early. A full bucket needs emptying before it needs explaining."],
  },
  unfair: {
    open: ["That's not okay. You earned better than that.","Ouch. That's the sort of thing that replays in your head all evening.","No wonder you're wound up. That was unfair, plainly."],
    more: ["Being made to look small is its own kind of hurt, on top of the thing itself.","And the worst bit is carrying on afterwards as though nothing happened.","You're allowed to be angry about that without having to be reasonable straight away."],
    act: ["Say it once, calmly, and to the person: “When that happened, it wasn't fair on me. Next time I'd like you to check with me first.” Short is stronger. Write down what happened today while it's fresh, too."],
  },
  numb: {
    open: ["Nothing is a feeling too. It often turns up after too much, for too long. How long has it been like this?","That flat, far-away feeling is hard to explain to anyone. You explained it fine."],
    more: ["You don't have to force yourself to feel something. Small and ordinary is enough: some daylight, a warm drink, one person's voice.","If it's been a couple of weeks or more, a doctor is worth telling. It's common, and it can be helped."],
    act: ["One tiny real thing today: outside for five minutes, or a message to someone you like. Not to fix it, just to leave the door open. If it's been two weeks or longer, please see a doctor about it as well."],
  },
  onesided: {
    open: ["Always being the one who reaches out is tiring, and lonely in a quiet way.","That stings. It starts to feel like if you stopped, it would all just stop."],
    more: ["Your effort isn't the problem here. Where it's going might be.","It's hard not to take that personally, even when it's their habits and not you.","That would make me go a bit quiet too."],
    act: ["Pick one person and say it straight, once: “I like seeing you, and I'd love it if you asked me sometimes.” Then watch what they do rather than what they say."],
  },
  letdown: {
    open: ["Disappointed lands harder than angry, doesn't it. Especially from someone whose opinion you carry around.","Ouch. That one goes straight in."],
    more: ["One person's disappointment on one day isn't a verdict on you.","It hurts this much because you care what they think. That isn't a flaw.","The quiet way of saying it is nearly worse."],
    act: ["If there's a part that's yours, own that part and only that part. Then ask them for five minutes and say how it felt to hear it. You don't have to settle the whole relationship in one go."],
  },
  fedup: {
    open: ["Fair. People can be a lot.","Sounds like you've used up this month's supply of patience.","Understandable. I get switched off by people regularly."],
    more: ["Being let down once is annoying. Over and over, it wears a hole.","You don't have to be nice about it in here.","Some time off from everyone is allowed."],
    act: ["Take an evening off from everybody. Phone on silent, nobody else's problems. Then see who you actually miss; that's useful to know."],
  },
  masking: {
    open: ["Okay. I'll take your word for it, and the door's open if that changes.","Alright. You don't have to explain it to me.","Mm. Fine can mean a lot of things. No pressure from me."],
    more: ["We can talk about something else entirely, if that's easier.","Still here, whichever way it goes."],
    act: ["Do one ordinary comforting thing, food or a shower or bed. You can sort out the rest later."],
  },
  warm: {
    open: ["Oh, that's lovely. Small things like that stay with you.","That's the good stuff right there.","Aw. That means you left a mark on someone."],
    more: ["Keep hold of that one.","That's one to put somewhere safe."],
    act: ["Tell them it made your day. People almost never find out."],
  },
  goodday: {
    open: ["Oh good. You were due one of those.","Love that. What made it a good one?","Nice. Days like that are worth noticing."],
    more: ["Hold on to a bit of that for later in the week.","That's a good one to fall asleep on."],
    act: ["Write down one line about it. It's a nice thing to find on a worse day."],
  },
  win: {
    open: ["Look at you! That deserves a proper moment.","Yes! Well done, you.","Oh, that's brilliant. What was the best bit?"],
    more: ["You did that. Not luck.","Enjoy it for a bit before you move on to the next thing."],
    act: ["Celebrate it properly, even in a small way. Something nice to eat, or telling one person who'll be pleased for you."],
  },
};

/** Owning it when she got it wrong. */
export const OWN: Record<string, string[]> = {
  listen: ["You're right. Sorry, I went past it.","Fair. I missed what you were telling me."],
  questions: ["Fair enough. No more questions.","Got it. I'll stop asking.","Sorry, that was a lot of questions. Done."],
  repeat: ["Caught. I do lean on the same lines.","You're right, I was going round in circles."],
  robot: ["Ha. Fair. Let me try that again, like a person would.","Yeah, that came out like a leaflet."],
  help: ["Fair. That was no use to you.","You're right, that didn't help. Sorry."],
  wrong: ["Sorry, I got that wrong.","My mistake, I lost the thread there."],
};
export const BACK: Record<string, string> = {
  "work": "You were telling me about work, and that's the part that matters.",
  "study": "You were telling me about your studies. Back to that.",
  "family": "You were telling me about your family. Let's go back to that.",
  "partner": "You were telling me about your relationship. Back to that.",
  "friends": "You were telling me about your friends. Back to that.",
  "money": "You were telling me about money. Back to that.",
  "sleep": "You were telling me about sleep. Back to that."
};

/** Moments worth a reply of their own: someone they love being ill, missing someone, a new job or a new puppy, a racing heart. */
export const MOMENTS: { k: string; re: RegExp; not: RegExp | null; open: string[]; more: string[] }[] = [
  { k: "racing", re: /\b(my )?heart('s| is| keeps| won't stop)? (racing|pounding|beating (so |really )?fast)\b|\bcan't catch my breath\b|\bi'm shaking\b|\bpanick?ing\b/, not: /\b(excited|date|gym|running|run|coffee)\b/,
    open: ["Okay. I'm right here. Put both feet on the floor and breathe out for longer than you breathe in. In for four, out for six. If this is panic, it peaks and then passes, usually within about ten minutes. If you get chest pain, feel faint or can't breathe, call {E}."],
    more: ["Keep going with the slow out-breath. Name three things you can see, out loud.","You're doing it. It's already on its way down, even if it doesn't feel like it yet."] },
  { k: "illkin", re: /\bmy (?:mum|mom|mother|dad|father|sister|brother|wife|husband|partner|girlfriend|boyfriend|son|daughter|gran|nan|nana|granny|grandma|grandpa|grandad|grandfather|grandmother|aunt|uncle|cousin|friend|best friend|baby|kid|dog|cat)\b.{0,20}\b(ill|sick|poorly|unwell|in (the )?hospital|cancer|having (an? )?(operation|surgery)|diagnosed|not well|in a coma|dying)\b/, not: null,
    open: ["Oh no. I'm sorry. That's frightening, and there's so little you can do but wait.","I'm really sorry. How are they doing right now?"],
    more: ["And how are you doing? People forget to ask the ones doing the worrying.","Eat something and sleep when you can. You're no use to them run into the ground.","You don't have to be the strong one in here."] },
  { k: "missing", re: /\bi (really |just |still |do )?miss (my (old )?(\w+ )?((?:mum|mom|mother|dad|father|sister|brother|wife|husband|partner|girlfriend|boyfriend|son|daughter|gran|nan|nana|granny|grandma|grandpa|grandad|grandfather|grandmother|aunt|uncle|cousin|friend|best friend|baby|kid|dog|cat)|friends?|family|parents|home|ex)|him|her|them|home|being home)\b/, not: null,
    open: ["That ache is just love with nowhere to go for a minute.","Missing someone turns up in the oddest places. What brought them to mind?","Yeah. Some people leave a very particular gap."],
    more: ["That's a lovely thing to have kept.","Tell me something else about them, if you like.","You can miss them and still have an okay day. Both are allowed."] },
  { k: "newpet", re: /\b(got|getting|adopted|rescued|have) (a |an |our |my )?(new )?(dog|puppy|cat|kitten|rabbit|bunny|hamster|bird|parrot|tortoise|guinea pig)\b(?! (bite|scratch))/, not: /\b(sick|ill|died|vet|lost|put down)\b/,
    open: ["Oh, brilliant! What are they called?","Wait, really? Tell me everything. Name first."],
    more: ["Excellent name. No notes.","I'd like it on record that I approve.","Your shoes are in danger, you know that?"] },
  { k: "news", re: /\b(started|starting|got) (a |my |the )?(new )?(job|role|course|school|house|flat|apartment|car|bike|baby niece|baby nephew)\b|\bmoved (into|to) (a |my |our )?(new|own)\b|\b(we're|i'm|got) (engaged|getting married|having a baby|expecting)\b|\bbecame an? (uncle|aunt|dad|mum|mom)\b/, not: /\b(fired|lost|hate|stress\w*|anxious|nervous|scared|dread\w*|worried|sad|miss|but)\b/,
    open: ["Oh, that's big news! How's it going so far?","Look at you. New things! How are you finding it?"],
    more: ["I like the sound of that.","New things are tiring even when they're good, so go easy on yourself this week.","Tell me the best bit so far, and the weirdest."] },
  { k: "annoy", re: /\b(ruined my (evening|night|day|morning|weekend|lunch)|(phone|battery|laptop|wi-?fi|internet|power) (just )?(died|went( off| out| down)?|cut out)|missed (the|my) (bus|train|flight|alarm|stop)|spil(led|t) (my |the )?\w+|locked (myself )?out|(it's|it is) raining again|stubbed my toe|burnt (my |the )?(dinner|toast|food|lunch)|stuck in traffic|lost my (keys|wallet|earphones?|airpods?|umbrella))\b/, not: /\b(cry\w*|sob\w*|always|everything)\b/,
    open: ["Ugh, of course it did.","Oh, that's annoying.","Typical. The one time you needed it."],
    more: ["And there's nobody to be cross at, which is the worst kind.","That's used up its share of today. It gets no more of your evening."] },
  { k: "ordinary", re: /^(nothing (special|much|really|new)|not much|same (old|as usual|as always)|just (a )?normal( day)?|the usual|work and stuff|just work|just stuff)[ .!]*$|\b(work|school|uni|today|it|day) (was|is) (fine|ok|okay|alright)\b/, not: /\b(but|not)\b/,
    open: ["An ordinary day is underrated.","Fair enough. Some days are just days.","Steady. I'll take steady."],
    more: ["Anything good to eat, at least?","Quiet's allowed. I'm happy just keeping you company."] },
];
