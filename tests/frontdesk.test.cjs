// Run with: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const FD = require("../assets/frontdesk.js");

// A made-up shop with every fact filled in.
const shop = {
  name: "Corner Chair Barbershop",
  kind: "barber",
  phone: "(773) 555-0142",
  text: "(773) 555-0142",
  address: "100 Example Ave, Chicago, IL",
  area: "Chatham",
  timezone: "America/Chicago",
  // Monday first. Closed Sunday and Monday.
  hours: [null, [540, 1140], [540, 1140], [540, 1140], [540, 1200], [480, 1080], null],
  services: [
    { name: "Haircut", price: "$30", note: "Fades, tapers and classic cuts, finished clean." },
    { name: "Lining", price: "$15", note: "A crisp edge-up between cuts." },
    { name: "Haircut & beard", price: "$40", note: "Full cut plus beard shape and line." },
    { name: "Beard trim", price: "$15", note: "Shape, line and tidy." },
    { name: "Kids' cut", price: "$20", note: "Patient barbers, sharp results." }
  ],
  staff: ["Mel", "Tati", "Rocko"],
  walkIns: "both",
  payments: ["cash", "Cash App", "cards"],
  parking: "Free street parking out front.",
  extra: [{ q: ["wifi", "wi fi"], a: "Yes, free wifi. Ask your barber for the password." }]
};
const sample = { ...shop, text: "", walkIns: "", payments: [], parking: "", extra: [], sample: true, plug: "+17086829676",
  services: shop.services.map((s) => ({ name: s.name, note: s.note, price: "" })) };

// Chicago is UTC-6 in December. Dec 3, 2026 is a Thursday.
const thuNoon = new Date("2026-12-03T18:00:00Z");   // Thu 12:00 PM
const thuLate = new Date("2026-12-04T03:30:00Z");   // Thu 9:30 PM
const satNight = new Date("2026-12-06T02:00:00Z");  // Sat 8:00 PM
const friEarly = new Date("2026-12-04T13:00:00Z");  // Fri 7:00 AM
const ask = (q, when = thuNoon, cfg = shop) => FD.reply(cfg, q, when);

test("clock reads the shop's own time zone", () => {
  assert.deepEqual(FD.clock(shop, thuNoon), { day: 3, mins: 720 });
  assert.deepEqual(FD.clock({ timezone: "America/New_York" }, thuNoon), { day: 3, mins: 780 });
});

test("open and closed status", () => {
  assert.equal(FD.status(shop, thuNoon).open, true);
  assert.match(FD.status(shop, thuNoon).text, /open now until 7 PM/);
  assert.match(FD.status(shop, thuLate).text, /closed right now\. We open tomorrow at 9 AM/);
  assert.match(FD.status(shop, friEarly).text, /We open today at 9 AM/);
  // Saturday night: Sunday and Monday are closed, so it skips to Tuesday.
  assert.match(FD.status(shop, satNight).text, /We open Tuesday at 9 AM/);
  assert.equal(FD.status({ name: "x" }, thuNoon).known, false);
});

test("hours questions", () => {
  assert.equal(ask("are you open").intent, "hours");
  assert.match(ask("are you open").text, /open now until 7 PM/);
  assert.match(ask("are you open right now?", thuLate).text, /^We're closed right now\. We open tomorrow at 9 AM\.$/);
  assert.match(ask("are you open today", friEarly).text, /^We're closed right now\. We open today at 9 AM\. Today's hours are 9 AM to 8 PM\.$/);
  assert.match(ask("are you open today", satNight).text, /We open Tuesday at 9 AM/);
  assert.match(ask("are you open sunday?").text, /closed Sunday/);
  assert.match(ask("what time do you close on saturday").text, /open Saturday from 8 AM to 6 PM/);
  assert.match(ask("open tomorrow?").text, /open Friday from 9 AM to 8 PM/);
  assert.match(ask("what are your hours").text, /Sat {2}8 AM to 6 PM/);
  assert.match(ask("what are your hours").text, /Sun {2}Closed/);
});

test("prices come only from the shop's own list", () => {
  assert.equal(ask("how much is a haircut").text, "Haircut is $30.");
  assert.equal(ask("How much for a beard trim?").text, "Beard trim is $15.");
  assert.equal(ask("how much is a fade").text, "Haircut is $30.");
  assert.equal(ask("price for a kids cut").text, "Kids' cut is $20.");
  assert.match(ask("prices").text, /Haircut {2}\$30\nLining {2}\$15/);
  const r = ask("how much is a haircut", thuNoon, sample);
  assert.equal(r.intent, "price");
  assert.doesNotMatch(r.text, /\$\d/);
  assert.match(r.text, /sample/);
});

test("a missing fact is admitted, never invented", () => {
  const bare = { name: "Bare Shop", phone: "(773) 555-0100" };
  for (const q of ["prices", "are you open", "do you take walk ins", "where are you", "do you take cash app", "where do I park"]) {
    const r = FD.reply(bare, q, thuNoon);
    assert.match(r.text, /I don't have .* here, and I'd rather not guess/, q);
    assert.ok(r.actions.some((a) => a.href === "tel:+17735550100"), q + " offers the phone");
  }
});

test("everyday questions", () => {
  assert.equal(ask("do you take walk-ins?").intent, "walkins");
  assert.equal(ask("do I need an appointment").intent, "walkins");
  assert.equal(ask("where are you located").intent, "where");
  assert.match(ask("where are you located").text, /100 Example Ave, Chicago, IL, in Chatham/);
  assert.equal(ask("where can I park").text, "Free street parking out front.");
  assert.equal(ask("do you take cash app").text, "We take cash, Cash App and cards.");
  assert.equal(ask("who cuts hair there").text, "You can ask for Mel, Tati and Rocko.");
  assert.equal(ask("who are the barbers").intent, "staff");
  assert.match(ask("do you cut kids hair").text, /Kids' cut is \$20/);
  assert.match(ask("do you do fades").text, /^Yes\. Haircut is \$30\./);
  assert.match(ask("do you do locs").text, /^Here's the menu/);
  assert.equal(ask("can I talk to someone").intent, "human");
  assert.equal(ask("do you have wifi").intent, "custom");
  assert.equal(ask("thanks!").intent, "thanks");
});

test("booking words start the booking steps", () => {
  for (const q of ["can I book for saturday", "I need an appointment tomorrow", "any openings today?", "schedule a cut"]) {
    assert.equal(ask(q).flow, "book", q);
  }
});

test("an unknown question goes to the shop instead of getting a guess", () => {
  const r = ask("do you sell durags");
  assert.equal(r.intent, "unknown");
  assert.equal(r.actions[0].preview, "Hi, I have a question: do you sell durags. Sent from the Corner Chair Barbershop website.");
  assert.match(FD.questionText(shop, "Do you do locs?"), /locs\? Sent from/);
  assert.ok(r.actions[1].href.startsWith("sms:+17735550142?&body=Hi%2C%20I%20have%20a%20question"));
  // A sample shows the text and sends nothing to the shop.
  const s = ask("do you sell durags", thuNoon, sample);
  assert.ok(s.actions[0].preview);
  assert.ok(s.actions.every((a) => !a.href || a.href.startsWith("sms:+17086829676")));
});

test("booking request text", () => {
  assert.equal(
    FD.bookingText(shop, { name: "Marcus", service: "Haircut & beard", day: "Saturday", time: "Afternoon" }),
    "Hi, it's Marcus. Can I book a Haircut & beard for Saturday afternoon? Sent from the Corner Chair Barbershop website.");
  assert.match(FD.bookingText(shop, { name: "Dee", service: "Not sure yet", day: "Today", time: "Evening" }), /Can I book a time for this evening\?/);
  assert.match(FD.bookingText(shop, { name: "Dee", service: "Edge up", day: "Tomorrow", time: "First opening" }), /book an Edge up for the first opening tomorrow\?/);
  assert.match(FD.bookingText(shop, { name: "Dee", service: "Lining", day: "Friday", time: "First opening" }), /for the first opening on Friday\?/);
  // A day picked by button, then a time typed in.
  assert.match(FD.bookingText(shop, { name: "Dee", service: "Lining", day: "Tomorrow around 2", time: null }), /book a Lining for tomorrow around 2\?/);
});

test("day and time choices follow the shop's hours", () => {
  assert.deepEqual(FD.dayOptions(shop, thuNoon).map((d) => d.label), ["Today", "Tomorrow", "Saturday", "Tuesday", "Wednesday"]);
  assert.equal(FD.dayOptions(shop, thuLate)[0].label, "Tomorrow");
  assert.deepEqual(FD.timeOptions(shop, 5), ["Morning", "Afternoon", "Evening", "First opening"]);
  assert.deepEqual(FD.timeOptions({ hours: [[780, 1020]] }, 0), ["Afternoon", "First opening"]);
});

test("today's time choices leave out the part of the day that is over", () => {
  // Thursday is open 9 AM to 7 PM. The third value is the minute of the day right now.
  assert.deepEqual(FD.timeOptions(shop, 3, 600), ["Morning", "Afternoon", "Evening", "First opening"]);
  assert.deepEqual(FD.timeOptions(shop, 3, 900), ["Afternoon", "Evening", "First opening"]);
  assert.deepEqual(FD.timeOptions(shop, 3, 1050), ["Evening", "First opening"]);
  // Any other day still gets the whole day.
  assert.deepEqual(FD.timeOptions(shop, 3), ["Morning", "Afternoon", "Evening", "First opening"]);
});

test("a question typed in the middle of booking is told apart from an answer", () => {
  const side = (q) => FD.sideQuestion(shop, q, thuNoon);
  assert.equal(side("how much is a lining?").text, "Lining is $15.");
  assert.equal(side("prices").intent, "price");
  assert.equal(side("do you take cash app?").intent, "pay");
  assert.equal(side("what time do you close").intent, "hours");
  assert.equal(side("where do I park?").intent, "parking");
  // These are answers to "what do you need", "what day" and "what time".
  for (const a of ["Haircut", "kids cut", "a fade", "Saturday", "tomorrow", "any time saturday", "late afternoon", "morning", "can I come at 3?", "do you sell durags?"]) {
    assert.equal(side(a), null, a);
  }
});

test("where a request goes", () => {
  assert.equal(FD.channel(shop), "sms");
  assert.equal(FD.channel({ ...shop, text: "" }), "call");
  assert.equal(FD.channel(sample), "preview");
});

test("owner texts", () => {
  const t = FD.ownerTexts(shop, "Marcus");
  assert.match(t.missed, /^Hi Marcus, this is Corner Chair Barbershop\. Sorry we missed your call\./);
  assert.match(t.review, /google\.com\/maps\/search/);
  assert.match(FD.ownerTexts({ ...shop, reviewUrl: "https://g.page/r/abc/review" }).review, /^Hi, thanks .*https:\/\/g\.page\/r\/abc\/review$/);
  assert.match(FD.ownerTexts({ ...shop, bookingUrl: "https://book.example/cc" }).rebook, /Book here: https:\/\/book\.example\/cc$/);
});

test("reads a sample-site record", () => {
  const all = require("../shops.json");
  const cfg = FD.fromSample(all["in-da-cut"], { plug: "+17086829676" });
  assert.equal(cfg.name, "In Da Cut");
  assert.equal(cfg.sample, true);
  assert.equal(cfg.address, "8126 S Cottage Grove Ave, Chicago, IL");
  assert.equal(cfg.services[0].name, "Haircut");
  assert.equal(cfg.hours.length, 7);
  for (const slug of Object.keys(all)) {
    const c = FD.fromSample(all[slug]);
    for (const q of ["are you open", "prices", "book", "where are you", "who works there", "do you sell durags"]) {
      const r = FD.reply(c, q, thuNoon);
      assert.equal(typeof r.text, "string", slug + ": " + q);
      assert.ok(!r.actions.some((a) => a.href && a.href.startsWith("sms:" + FD.telLink(c.phone).slice(4))), slug + " sample never texts the shop");
    }
  }
  const live = FD.fromSample({ ...all["in-da-cut"], fd: { live: true, text: "(773) 555-0199", prices: { Haircut: "$30" } } });
  assert.equal(live.sample, false);
  assert.equal(FD.reply(live, "how much is a haircut", thuNoon).text, "Haircut is $30.");
});
