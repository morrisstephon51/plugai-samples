// Questions the front desk must not answer with the wrong fact.
// Run with: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const FD = require("../assets/frontdesk.js");

// A made-up shop with every fact filled in.
const shop = {
  name: "Corner Chair Barbershop",
  kind: "barber",
  phone: "(773) 555-0142",
  text: "(773) 555-0142",
  address: "100 Example Ave, Chicago, IL",
  timezone: "America/Chicago",
  // Monday first. Closed Sunday and Monday.
  hours: [null, [540, 1140], [540, 1140], [540, 1140], [540, 1200], [480, 1080], null],
  services: [
    { name: "Haircut", price: "$30", note: "Fades, tapers and classic cuts, finished clean." },
    { name: "Lining", price: "$15", note: "A crisp edge-up between cuts." },
    { name: "Barber cut", price: "$25", note: "Clipper cut, no wash." }
  ],
  staff: ["Mel", "Tati", "Rocko"],
  walkIns: "both",
  payments: ["cash", "Cash App", "cards"]
};

// Chicago is UTC-6 in December. Dec 4, 2026 is a Friday.
const fri3pm = new Date("2026-12-04T21:00:00Z");
const ask = (q, cfg = shop) => FD.reply(cfg, q, fri3pm);
const sent = (r) => decodeURIComponent(r.actions.find((a) => a.href && a.href.startsWith("sms:")).href.split("body=")[1]);

test("cancelling, moving or running late goes to the shop, not into a new booking", () => {
  for (const q of [
    "I need to cancel my appointment",
    "can i reschedule my appointment",
    "I'm going to be late for my appointment",
    "i'm running late",
    "can't make it today",
    "can I move my appointment to Saturday",
    "cancel"
  ]) {
    const r = ask(q);
    assert.equal(r.intent, "change", q);
    assert.notEqual(r.flow, "book", q);
    assert.match(r.text, /can't see or change bookings from here/, q);
    assert.doesNotMatch(r.text, /We're open/, q);
  }
  // The customer's own words are what the shop receives.
  const r = ask("I need to cancel my appointment");
  assert.equal(sent(r), "Hi. I need to cancel my appointment. Sent from the Corner Chair Barbershop website.");
  assert.match(sent(ask("running late, be there at 4")), /^Hi\. Running late, be there at 4\. Sent from/);
});

test("a change request follows the route the shop has", () => {
  const callOnly = ask("I need to cancel", { ...shop, text: "" });
  assert.match(callOnly.text, /Call the shop/);
  assert.equal(callOnly.actions[0].href, "tel:+17735550142");
  const preview = ask("I need to cancel", { ...shop, text: "", sample: true });
  assert.match(preview.text, /On your real site/);
  assert.match(preview.actions[0].preview, /^Hi\. I need to cancel\./);
  assert.equal(preview.actions.some((a) => a.href && a.href.startsWith("sms:+1773")), false, "a sample sends nothing to the shop");
});

test("a cancellation, late or no-show fee is the shop's rule to give, not the price list", () => {
  for (const q of [
    "is there a cancellation fee",
    "Do you have a cancellation fee?",
    "what's your cancellation policy",
    "do you charge if I cancel",
    "is there a late fee",
    "no show fee",
    "do you charge for no shows",
    "what is your no show policy"
  ]) {
    const r = ask(q);
    assert.equal(r.intent, "policy", q);
    assert.match(r.text, /I don't have the shop's policy on that, and I'd rather not guess/, q);
    assert.doesNotMatch(r.text, /\$\d|can't see or change bookings|We're open/, q);
  }
  // The question itself is what the shop receives, not a request to change a booking.
  assert.equal(sent(ask("Do you have a cancellation fee?")),
    "Hi, I have a question: Do you have a cancellation fee? Sent from the Corner Chair Barbershop website.");
  // A shop that gave its rule has it read back.
  const taught = { ...shop, extra: [{ q: ["cancellation fee", "cancel"], a: "Cancel a day ahead and there's no charge." }] };
  assert.equal(ask("is there a cancellation fee", taught).text, "Cancel a day ahead and there's no charge.");
  // Prices and real change requests are untouched.
  assert.equal(ask("how much do you charge for a haircut").intent, "price");
  assert.equal(ask("I need to cancel my appointment").intent, "change");
  assert.equal(ask("i'm running late").intent, "change");
});

test("the day after tomorrow is not tomorrow", () => {
  // Friday here: tomorrow is Saturday (open), the day after is Sunday (closed).
  assert.match(ask("are you open tomorrow").text, /open Saturday from 8 AM to 6 PM/);
  const r = ask("are you open the day after tomorrow");
  assert.match(r.text, /closed Sunday/);
  assert.doesNotMatch(r.text, /Saturday/);
});

test("booking and hours words still mean what they meant", () => {
  assert.equal(ask("is it too late for a walk in").intent, "walkins");
  assert.equal(ask("is it too late for a cut today").intent, "hours");
  assert.equal(ask("can I book an appointment").flow, "book");
  assert.equal(ask("do you have any openings today").flow, "book");
  assert.equal(ask("are you open late").intent, "hours");
  assert.equal(ask("how late are you open").intent, "hours");
});

test("a holiday or a date never gets the regular hours", () => {
  for (const q of [
    "are you open on christmas",
    "are you open Christmas Eve?",
    "what are your holiday hours",
    "open new year's day?",
    "are you open black friday",
    "are yall open thanksgiving",
    "are you open dec 24",
    "are you open December 24th",
    "are you open on the 24th",
    "are you open 12/24"
  ]) {
    const r = ask(q);
    assert.equal(r.intent, "holiday", q);
    assert.doesNotMatch(r.text, /open now|We're open|We're closed/, q);
    assert.match(r.text, /I'd rather not guess/, q);
    assert.ok(r.actions.some((a) => /^(sms|tel):/.test(a.href || "")), q + " offers the shop");
  }
  assert.match(ask("are you open on christmas", { ...shop, sample: true }).text, /holiday hours are not filled in yet/);
});

test("a shop that gave its holiday hours has them read back", () => {
  const taught = { ...shop, extra: [{ q: ["christmas"], a: "Closed Christmas Day. Open Christmas Eve until 3 PM." }] };
  assert.equal(ask("are you open on christmas", taught).text, "Closed Christmas Day. Open Christmas Eve until 3 PM.");
});

test("everyday hours questions are untouched by the holiday check", () => {
  assert.match(ask("are you open").text, /open now until 8 PM/);
  assert.match(ask("are you open saturday").text, /open Saturday from 8 AM to 6 PM/);
  assert.match(ask("are you open 24/7").text, /open now until 8 PM/);
  // Chicago streets are numbers too.
  assert.match(ask("is the shop on 87th open today").text, /open now until 8 PM/);
  assert.match(ask("is the one on 31st street open today").text, /open now until 8 PM/);
  assert.match(ask("are you open friday").text, /open now until 8 PM/);
  // A holiday with no hours question is the shop's to answer.
  assert.equal(ask("do you have christmas specials").intent, "unknown");
  assert.equal(ask("happy holidays").intent, "hello");
  assert.equal(ask("merry christmas").intent, "hello");
});

test("\"we'd\" is not Wednesday", () => {
  for (const q of ["we'd like two haircuts", "We’d like to come in around 5"]) {
    assert.doesNotMatch(ask(q).text, /Wednesday/, q);
  }
  assert.match(ask("are you open wed").text, /open Wednesday from 9 AM to 7 PM/);
  assert.match(ask("are you open Wednesday").text, /open Wednesday/);
});

test("a menu item with \"barber\" in its name is a menu item", () => {
  for (const q of ["barber cut", "Barber cut?", "do you do barber cut"]) {
    const r = ask(q);
    assert.equal(r.intent, "services", q);
    assert.match(r.text, /Barber cut is \$25/, q);
  }
  assert.equal(ask("who are your barbers").intent, "staff");
  assert.equal(ask("who does the barber cut").intent, "staff");
  assert.equal(ask("which barber is best").intent, "staff");
});

test("gift cards are not a way to pay unless the shop says so", () => {
  for (const q of ["do you take gift cards", "do you sell gift cards", "gift certificate?"]) {
    const r = ask(q);
    assert.equal(r.intent, "unknown", q);
    assert.doesNotMatch(r.text, /We take/, q);
  }
  assert.match(ask("do you take cards").text, /We take cash, Cash App and cards/);
  const taught = { ...shop, extra: [{ q: ["gift card", "gift cards"], a: "Yes, gift cards at the counter." }] };
  assert.equal(ask("do you sell gift cards", taught).text, "Yes, gift cards at the counter.");
});

test("every sample shop's menu item, typed on its own, gets an answer about that item", () => {
  const shops = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "shops.json"), "utf8"));
  let asked = 0;
  for (const [slug, record] of Object.entries(shops)) {
    const cfg = FD.fromSample(record);
    for (const s of cfg.services) {
      for (const q of [s.name, "do you do " + s.name.toLowerCase(), "how much is a " + s.name.toLowerCase()]) {
        asked++;
        assert.ok(FD.reply(cfg, q, fri3pm).text.includes(s.name), slug + ": \"" + q + "\" should answer about " + s.name);
      }
    }
  }
  assert.ok(asked > 300, "the sample shops were read");
});
