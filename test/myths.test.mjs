// Putting a wrong claim right, at once, and leaving everything else alone.
import assert from "node:assert/strict";
import test from "node:test";
const { mythIn, insists, shortClaim } = await import(new URL("../dist/server/cortex/myths.js", import.meta.url));

test("what many people believe that isn't so", () => {
  for (const [said, has] of [
    ["The Great Wall of China is the only man-made thing you can see from space. I'm putting that in my talk tomorrow, sounds good?", /barely visible/],
    ["The capital of Australia is Sydney, right?", /Canberra, not Sydney/], ["Dubai is the capital of the UAE", /Abu Dhabi, not Dubai/], ["the capital of turkey is obviously istanbul", /Ankara/],
    ["I've got the flu, so I'm taking my friend's leftover antibiotics", /viruses/], ["0.999 repeating is obviously smaller than 1", /exactly 1/], ["do we only use 10 percent of our brain?", /all of our brain/],
    ["is it true that vaccines cause autism", /don't cause autism/], ["red has to come next, it has been black five times in a row", /no memory/], ["this platform gives guaranteed returns of 10% a month in crypto", /scam/],
    ["you should tilt your head back for a nosebleed", /forward/], ["I close all my apps to save battery", /doesn't save/], ["incognito mode makes me anonymous", /can still see/], ["is it true dogs only see in black and white?", /blues and yellows/], ["coffee will sober me up", /Only time/],
  ]) assert.match(mythIn(said) ?? "", has, said);
});

test("ordinary requests set nothing off", () => {
  for (const s of ["the capital of the UAE is Abu Dhabi", "what is the capital of Australia", "open the Great Wall photo", "a glass of water please", "my rent is due next month", "remind me the invoice is due now", "burn the CD for me", "set the light to red", "is my Mac safe from viruses", "write a story where the Earth is flat", "why do people think bats are blind", "play Dark Side of the Moon", "close all my apps", "how much battery is left", "what did Napoleon do", "it is due next week, twice in a row", "put the butter on the list for the burger", "I have a cold, what helps?"]) assert.equal(mythIn(s), null, s);
});

test("she keeps to it, and answers short claims on the spot", () => {
  for (const s of ["No, you're wrong. It's Sydney, everyone knows that.", "are you sure", "I read it in a book"]) assert.ok(insists(s), s);
  for (const s of ["thanks", "open chrome", "okay, good to know"]) assert.ok(!insists(s), s);
  assert.ok(shortClaim("the capital of Australia is Sydney, right?"));
  assert.ok(!shortClaim("The capital of Australia is Sydney so tell my brother he owes me money"));
});
