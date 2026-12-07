// The widget itself, tapped and typed into the way a customer would.
// Run with: node --test tests/
// No browser here, so this file stands in a small page for the widget to draw on.
const test = require("node:test");
const assert = require("node:assert/strict");

function fakeNode(tag) {
  const n = {
    tag, children: [], className: "", textContent: "", attrs: {}, on: {}, style: { setProperty() {} },
    classList: { add(c) { n.className += " " + c; } },
    appendChild(c) { n.children.push(c); return c; },
    setAttribute(k, v) { n.attrs[k] = v; },
    addEventListener(type, fn) { (n.on[type] = n.on[type] || []).push(fn); },
    attachShadow() { n.shadow = fakeNode("#shadow"); return n.shadow; },
    focus() {}, remove() {}
  };
  return n;
}
globalThis.document = {
  body: fakeNode("body"),
  createElement: fakeNode,
  createTextNode: (text) => ({ tag: "#text", className: "", children: [], textContent: text }),
  getElementById: () => null,
  querySelector: () => null
};
globalThis.addEventListener = () => {};

const FD = require("../assets/frontdesk.js");

const shop = {
  name: "Corner Chair Barbershop",
  kind: "barber",
  phone: "(773) 555-0142",
  text: "(773) 555-0142",
  timezone: "America/Chicago",
  // Monday first. Closed Sunday and Monday.
  hours: [null, [540, 1140], [540, 1140], [540, 1140], [540, 1200], [480, 1080], null],
  services: [
    { name: "Haircut", price: "$30", note: "Fades, tapers and classic cuts, finished clean." },
    { name: "Lining", price: "$15", note: "A crisp edge-up between cuts." }
  ]
};

// Chicago is UTC-6 in December. Dec 3, 2026 is a Thursday.
const thu3pm = new Date("2026-12-03T21:00:00Z");

function open(t, now = thu3pm, cfg = shop) {
  t.mock.timers.enable({ apis: ["Date"], now });
  const root = FD.mount(cfg, { open: true }).host.shadow;
  const walk = (n, out = []) => { out.push(n); n.children.forEach((c) => walk(c, out)); return out; };
  const text = (n) => n.textContent + n.children.map(text).join("");
  const find = (cls) => walk(root).find((n) => n.className.split(" ").includes(cls));
  const buttons = (label) => walk(root).filter((n) => n.tag === "button" && n.textContent === label);
  const click = (b) => b.on.click.forEach((fn) => fn({}));
  const page = {
    buttons,
    // What a finger can do: a switched-off button does nothing.
    tap(label) {
      const b = buttons(label).find((x) => !x.disabled);
      assert.ok(b, "a button to tap: " + label);
      click(b);
    },
    // A tap that gets through anyway (a button that was never switched off).
    force(b) { click(b); },
    type(words) {
      const input = walk(root).find((n) => n.tag === "input");
      input.value = words;
      find("ask").on.submit.forEach((fn) => fn({ preventDefault() {} }));
    },
    lines() { return find("log").children.map(text); },
    choices() {
      const rows = find("log").children.filter((n) => n.className === "acts");
      return rows[rows.length - 1].children.filter((b) => !b.disabled).map((b) => b.textContent);
    }
  };
  return page;
}

test("choices left over from a booking that stopped can't be tapped", (t) => {
  const page = open(t);
  page.tap("Book a time");
  const stale = page.buttons("Haircut")[0];
  page.tap("Prices");                       // changed their mind and asked something else
  assert.equal(stale.disabled, true);
  const before = page.lines().length;
  assert.doesNotThrow(() => page.force(stale));
  assert.equal(page.lines().length, before, "a late tap adds nothing");
});

test("typing an answer switches the buttons for that step off", (t) => {
  const page = open(t);
  page.tap("Book a time");
  const stale = page.buttons("Lining")[0];
  page.type("Haircut");
  assert.equal(stale.disabled, true);
  page.tap("Tomorrow");
  page.tap("Morning");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Hi, it's Dee\. Can I book a Haircut for tomorrow morning\?/);
  const before = page.lines().length;
  assert.doesNotThrow(() => page.force(stale));
  assert.equal(page.lines().length, before);
});

test("typing a time switches the time buttons off too", (t) => {
  const page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Tomorrow");
  const stale = page.buttons("Morning")[0];
  page.type("around 2");
  assert.equal(stale.disabled, true);
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for tomorrow around 2\?/);
});

test("at 3 PM, today is not offered in the morning", (t) => {
  const page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Today");
  assert.deepEqual(page.choices(), ["Afternoon", "Evening", "First opening"]);
});

test("another day still offers the whole day", (t) => {
  const page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Saturday");
  assert.deepEqual(page.choices(), ["Morning", "Afternoon", "Evening", "First opening"]);
});

test("a question typed while booking gets answered and the booking carries on", (t) => {
  const page = open(t);
  page.tap("Book a time");
  page.type("how much is a lining?");
  assert.deepEqual(page.lines().slice(-3, -1), ["Lining is $15.", "What do you need?"]);
  assert.deepEqual(page.choices(), ["Haircut", "Lining", "Not sure yet"]);
  page.tap("Lining");
  page.type("what time do you close saturday?");
  assert.match(page.lines().slice(-3)[0], /open Saturday from 8 AM to 6 PM/);
  page.tap("Saturday");
  page.tap("Morning");
  page.type("Dee");
  const sent = page.lines().join("\n");
  assert.match(sent, /Hi, it's Dee\. Can I book a Lining for Saturday morning\?/);
  assert.doesNotMatch(sent, /Can I book a how much/);
});

test("typing today at 3 PM leaves the morning out, the same as tapping it", (t) => {
  const page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("today");
  assert.deepEqual(page.choices(), ["Afternoon", "Evening", "First opening"]);
  page.tap("Afternoon");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Hi, it's Dee\. Can I book a Haircut for this afternoon\?/);
});

test("a typed day gets that day's own hours", (t) => {
  // Saturday closes at 2 PM here, so there is no evening to offer.
  const shortSat = { ...shop, hours: shop.hours.map((h, i) => (i === 5 ? [540, 840] : h)) };
  for (const words of ["saturday", "Sat", "saturday works"]) {
    const page = open(t, thu3pm, shortSat);
    page.tap("Book a time");
    page.tap("Haircut");
    page.type(words);
    assert.deepEqual(page.choices(), ["Morning", "Afternoon", "First opening"], words);
    t.mock.timers.reset();
  }
  // Tomorrow is Friday: open 9 AM to 8 PM, the whole day.
  const page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("tomorrow");
  assert.deepEqual(page.choices(), ["Morning", "Afternoon", "Evening", "First opening"]);
});

test("a day typed with its time is not asked for the time again", (t) => {
  for (const [words, reads] of [
    ["this afternoon", "for this afternoon"],
    ["tomorrow morning", "for tomorrow morning"],
    ["Saturday at 2", "for Saturday at 2"],
    ["today around 5:30", "for today around 5:30"],
    ["tonight", "for tonight"],
    ["right now", "for right now"]
  ]) {
    const page = open(t);
    page.tap("Book a time");
    page.tap("Haircut");
    page.type(words);
    assert.equal(page.lines().at(-1), "And your first name?", words);
    page.type("Dee");
    assert.ok(page.lines().join("\n").includes("Hi, it's Dee. Can I book a Haircut " + reads + "?"), words + ": " + page.lines().at(-2));
    t.mock.timers.reset();
  }
});

test("a question at the first-name prompt is answered, not taken as the name", (t) => {
  const page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Tomorrow");
  page.tap("Morning");
  page.type("how much is a lining?");
  assert.deepEqual(page.lines().slice(-2), ["Lining is $15.", "And your first name?"]);
  page.type("Dee");
  const sent = page.lines().join("\n");
  assert.match(sent, /Hi, it's Dee\. Can I book a Haircut for tomorrow morning\?/);
  assert.doesNotMatch(sent, /it's how much/);
});

test("a first name that is also a front-desk word stays a name", (t) => {
  for (const name of ["Cash", "Price", "Will", "Sunny", "May"]) {
    const page = open(t);
    page.tap("Book a time");
    page.tap("Haircut");
    page.tap("Tomorrow");
    page.tap("Morning");
    page.type(name);
    assert.match(page.lines().join("\n"), new RegExp("Hi, it's " + name + "\\. Can I book a Haircut for tomorrow morning\\?"), name);
    t.mock.timers.reset();
  }
});

test("\"never mind\" in the middle of booking stops the booking", (t) => {
  for (const words of ["never mind", "Cancel", "nvm"]) {
    const page = open(t);
    page.tap("Book a time");
    const stale = page.buttons("Haircut")[0];
    page.type(words);
    assert.equal(stale.disabled, true, words);
    assert.match(page.lines().at(-1), /^No problem\./, words);
    page.type("how much is a lining");          // back to plain questions
    assert.match(page.lines().at(-1) + page.lines().at(-2), /Lining is \$15/, words);
    assert.equal(page.lines().some((l) => /first name/.test(l)), false, words);
    t.mock.timers.reset();
  }
});

test("\"cancel my appointment\" typed while booking stops the booking and goes to the shop", (t) => {
  const page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("actually I need to cancel my appointment");
  const lines = page.lines();
  assert.ok(lines.some((l) => /can't see or change bookings from here/.test(l)));
  assert.ok(lines.some((l) => /Hi\. Actually I need to cancel my appointment\. Sent from/.test(l)));
  assert.equal(lines.filter((l) => l === "What day works?").length, 1, "the day is not asked again");
  page.type("Saturday");                        // a plain question now, not the day for a booking
  assert.ok(page.lines().some((l) => /open Saturday from 8 AM to 6 PM/.test(l)));
  assert.equal(page.lines().some((l) => /What time of day|first name/.test(l)), false, "the booking did not carry on");
});

// The day buttons leave out a day the shop is closed. A typed day gets the same check.
test("a typed day the shop is closed is not booked", (t) => {
  for (const [words, says] of [
    ["Sunday", "We're closed Sunday."],
    ["sun", "We're closed Sunday."],
    ["Sunday at 2", "We're closed Sunday."],
    ["monday morning", "We're closed Monday."],
    ["sunday or monday", "We're closed Monday and Sunday."]
  ]) {
    const page = open(t);
    page.tap("Book a time");
    page.tap("Haircut");
    page.type(words);
    assert.deepEqual(page.lines().slice(-3, -1), [says, "What day works?"], words);
    assert.deepEqual(page.choices(), ["Today", "Tomorrow", "Saturday", "Tuesday", "Wednesday"], words);
    assert.equal(page.lines().some((l) => /What time of day|first name/.test(l)), false, words + ": no time or name asked for a closed day");
    page.tap("Saturday");                       // the booking carries on with a day the shop is open
    page.tap("Morning");
    page.type("Dee");
    const all = page.lines().join("\n");
    assert.match(all, /Hi, it's Dee\. Can I book a Haircut for Saturday morning\?/, words);
    assert.doesNotMatch(all, /Can I book a Haircut for (sun|mon)/i, words);
    t.mock.timers.reset();
  }
  // Saturday afternoon: tomorrow is Sunday.
  let page = open(t, new Date("2026-12-05T21:00:00Z"));
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("tomorrow");
  assert.deepEqual(page.lines().slice(-3, -1), ["We're closed tomorrow.", "What day works?"]);
  t.mock.timers.reset();
  // Two days, one of them open: the shop gets both and picks.
  page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("saturday or sunday");
  assert.equal(page.lines().at(-2), "What time of day?");
  assert.equal(page.lines().some((l) => /We're closed/.test(l)), false);
  page.tap("Morning");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for saturday or sunday morning\?/);
});

test("today typed on a day the shop is closed, or after it has closed, is not booked", (t) => {
  // Sunday at noon: closed all day.
  for (const words of ["today", "this afternoon", "tonight", "today at 5"]) {
    const page = open(t, new Date("2026-12-06T18:00:00Z"));
    page.tap("Book a time");
    page.tap("Haircut");
    page.type(words);
    assert.deepEqual(page.lines().slice(-3, -1), ["We're closed today.", "What day works?"], words);
    t.mock.timers.reset();
  }
  // Thursday closes at 7 PM. The Today button goes away at 6:30, so typing it gets the same answer.
  for (const [now, says] of [
    ["2026-12-04T00:45:00Z", "We close at 7 PM today, so it's too late to book for today."],   // 6:45 PM
    ["2026-12-04T03:00:00Z", "We closed at 7 PM today."]                                        // 9 PM
  ]) {
    for (const words of ["today", "tonight", "this evening", "right now"]) {
      const page = open(t, new Date(now));
      page.tap("Book a time");
      page.tap("Haircut");
      page.type(words);
      assert.deepEqual(page.lines().slice(-3, -1), [says, "What day works?"], words + " at " + now);
      assert.equal(page.choices().includes("Today"), false, words);
      assert.equal(page.lines().some((l) => /What time of day|first name/.test(l)), false, words);
      t.mock.timers.reset();
    }
  }
  // Five minutes earlier the Today button is still there, and typing it still works.
  const page = open(t, new Date("2026-12-04T00:25:00Z"));     // 6:25 PM
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("today");
  assert.deepEqual(page.choices(), ["Evening", "First opening"]);
});

test("a typed time of day the shop is not open for is not booked", (t) => {
  // 3 PM Thursday: this morning is gone.
  let page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("this morning");
  assert.deepEqual(page.lines().slice(-3, -1), ["We're open until 7 PM today.", "What time of day?"]);
  assert.deepEqual(page.choices(), ["Afternoon", "Evening", "First opening"]);
  page.tap("Afternoon");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Hi, it's Dee\. Can I book a Haircut for this afternoon\?/);
  assert.doesNotMatch(page.lines().join("\n"), /Can I book a Haircut for this morning/);
  t.mock.timers.reset();
  // Saturday closes at 2 PM here, so there is no Saturday night.
  const shortSat = { ...shop, hours: shop.hours.map((h, i) => (i === 5 ? [540, 840] : h)) };
  page = open(t, thu3pm, shortSat);
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("saturday night");
  assert.deepEqual(page.lines().slice(-3, -1), ["We're open Saturday from 9 AM to 2 PM.", "What time of day?"]);
  assert.deepEqual(page.choices(), ["Morning", "Afternoon", "First opening"]);
  page.tap("Morning");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for Saturday morning\?/);
  t.mock.timers.reset();
  // A shop with no hours on file can't check any of this, so the words go through as typed.
  page = open(t, thu3pm, { ...shop, hours: null });
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("sunday night");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for sunday night\?/);
});

test("the day after tomorrow, typed as the day, is not read as tomorrow", (t) => {
  // Friday 3 PM: tomorrow is Saturday (open), the day after is Sunday (closed).
  let page = open(t, new Date("2026-12-04T21:00:00Z"));
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("day after tomorrow");
  assert.deepEqual(page.lines().slice(-3, -1), ["We're closed Sunday.", "What day works?"]);
  t.mock.timers.reset();
  // Sunday noon: tomorrow is Monday (closed), the day after is Tuesday (open).
  page = open(t, new Date("2026-12-06T18:00:00Z"));
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("the day after tomorrow");
  assert.equal(page.lines().at(-2), "What time of day?");
  assert.deepEqual(page.choices(), ["Morning", "Afternoon", "Evening", "First opening"]);
});

test("a fee or policy question typed while booking is answered and the booking carries on", (t) => {
  const page = open(t);
  page.tap("Book a time");
  page.type("what is your no show policy");
  const lines = page.lines();
  assert.ok(lines.some((l) => /I don't have the shop's policy on that/.test(l)));
  assert.ok(lines.some((l) => /Hi, I have a question: what is your no show policy\. Sent from/.test(l)));
  assert.equal(lines.at(-2), "What do you need?");
  page.tap("Haircut");
  page.tap("Tomorrow");
  page.tap("Morning");
  page.type("Dee");
  const all = page.lines().join("\n");
  assert.match(all, /Hi, it's Dee\. Can I book a Haircut for tomorrow morning\?/);
  assert.doesNotMatch(all, /Can I book a what is your/);
  t.mock.timers.reset();
  // Not worded as a question, and still not taken as the service.
  const two = open(t);
  two.tap("Book a time");
  two.type("cancellation policy");
  assert.ok(two.lines().some((l) => /I don't have the shop's policy on that/.test(l)));
  assert.equal(two.lines().at(-2), "What do you need?");
  assert.equal(two.lines().some((l) => /What day works/.test(l)), false, "it was not taken as the service");
});

test("the half hour before closing is the cut-off, to the minute", (t) => {
  // Thursday closes at 7 PM. 6:29 is the last minute today can still be booked.
  let page = open(t, new Date("2026-12-04T00:29:00Z"));
  page.tap("Book a time");
  page.tap("Haircut");
  assert.equal(page.choices()[0], "Today");
  page.type("today");
  assert.equal(page.lines().at(-2), "What time of day?");
  assert.deepEqual(page.choices(), ["Evening", "First opening"]);
  t.mock.timers.reset();
  // 6:30 on the dot: the Today button is gone, and typing it gets the same answer.
  page = open(t, new Date("2026-12-04T00:30:00Z"));
  page.tap("Book a time");
  page.tap("Haircut");
  assert.equal(page.choices().includes("Today"), false);
  page.type("today");
  assert.deepEqual(page.lines().slice(-3, -1), ["We close at 7 PM today, so it's too late to book for today.", "What day works?"]);
  t.mock.timers.reset();
  // One minute before closing it is still "we close at"; at 7:00 it is "we closed at".
  for (const [now, says] of [
    ["2026-12-04T00:59:00Z", "We close at 7 PM today, so it's too late to book for today."],
    ["2026-12-04T01:00:00Z", "We closed at 7 PM today."]
  ]) {
    page = open(t, new Date(now));
    page.tap("Book a time");
    page.tap("Haircut");
    page.type("today");
    assert.deepEqual(page.lines().slice(-3, -1), [says, "What day works?"], now);
    t.mock.timers.reset();
  }
});

test("a time of day typed after a day is tapped has to be one the shop is open for", (t) => {
  // Saturday closes at 2 PM here, so the Saturday buttons have no Evening.
  const shortSat = { ...shop, hours: shop.hours.map((h, i) => (i === 5 ? [540, 840] : h)) };
  for (const words of ["evening", "Evening", "night", "in the evening"]) {
    const page = open(t, thu3pm, shortSat);
    page.tap("Book a time");
    page.tap("Haircut");
    page.tap("Saturday");
    assert.deepEqual(page.choices(), ["Morning", "Afternoon", "First opening"]);
    page.type(words);
    assert.deepEqual(page.lines().slice(-3, -1), ["We're open Saturday from 9 AM to 2 PM.", "What time of day?"], words);
    assert.deepEqual(page.choices(), ["Morning", "Afternoon", "First opening"], words);
    assert.equal(page.lines().some((l) => /first name/.test(l)), false, words + ": no name asked yet");
    page.tap("Afternoon");
    page.type("Dee");
    const all = page.lines().join("\n");
    assert.match(all, /Hi, it's Dee\. Can I book a Haircut for Saturday afternoon\?/, words);
    assert.doesNotMatch(all, /Can I book a Haircut for Saturday (evening|night|in the)/i, words);
    t.mock.timers.reset();
  }
  // 3 PM Thursday, Today tapped: the morning is gone.
  let page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Today");
  page.type("morning");
  assert.deepEqual(page.lines().slice(-3, -1), ["We're open until 7 PM today.", "What time of day?"]);
  assert.deepEqual(page.choices(), ["Afternoon", "Evening", "First opening"]);
  t.mock.timers.reset();
  // Tomorrow tapped, and tomorrow (Friday) ends at 2 PM here.
  const shortFri = { ...shop, hours: shop.hours.map((h, i) => (i === 4 ? [540, 840] : h)) };
  page = open(t, thu3pm, shortFri);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Tomorrow");
  page.type("evening");
  assert.deepEqual(page.lines().slice(-3, -1), ["We're open tomorrow from 9 AM to 2 PM.", "What time of day?"]);
  t.mock.timers.reset();
  // 7 AM Thursday, before a short day opens: the whole day's hours are said.
  const shortThu = { ...shop, hours: shop.hours.map((h, i) => (i === 3 ? [540, 840] : h)) };
  page = open(t, new Date("2026-12-03T13:00:00Z"), shortThu);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Today");
  page.type("evening");
  assert.deepEqual(page.lines().slice(-3, -1), ["We're open today from 9 AM to 2 PM.", "What time of day?"]);
  assert.deepEqual(page.choices(), ["Morning", "Afternoon", "First opening"]);
  t.mock.timers.reset();
  // A part of the day the shop IS open for goes through, and so does a clock time.
  for (const [words, reads] of [["night", "for tomorrow night"], ["late afternoon", "for tomorrow late afternoon"], ["around 2", "for tomorrow around 2"], ["whenever", "for tomorrow whenever"]]) {
    page = open(t);
    page.tap("Book a time");
    page.tap("Haircut");
    page.tap("Tomorrow");
    page.type(words);
    assert.equal(page.lines().at(-1), "And your first name?", words);
    page.type("Dee");
    assert.ok(page.lines().join("\n").includes("Can I book a Haircut " + reads + "?"), words + ": " + page.lines().at(-2));
    t.mock.timers.reset();
  }
  // A shop with no hours on file can't check, so the words go through as typed.
  page = open(t, thu3pm, { ...shop, hours: null });
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Sunday");
  page.type("late night");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for Sunday late night\?/);
  t.mock.timers.reset();
  // So does a day the front desk can't place on the calendar: all four choices, nothing refused.
  page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("next week");
  assert.deepEqual(page.choices(), ["Morning", "Afternoon", "Evening", "First opening"]);
  page.type("in the evening");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for next week in the evening\?/);
});

test("a day typed after a day is tapped is taken as the day, with the same checks", (t) => {
  // Tomorrow tapped, then a day the shop is closed.
  for (const [words, says] of [["actually Sunday", "We're closed Sunday."], ["sunday", "We're closed Sunday."], ["Monday at 2", "We're closed Monday."]]) {
    const page = open(t);
    page.tap("Book a time");
    page.tap("Haircut");
    page.tap("Tomorrow");
    page.type(words);
    assert.deepEqual(page.lines().slice(-3, -1), [says, "What day works?"], words);
    assert.deepEqual(page.choices(), ["Today", "Tomorrow", "Saturday", "Tuesday", "Wednesday"], words);
    assert.equal(page.lines().some((l) => /first name/.test(l)), false, words + ": no name asked for a closed day");
    page.tap("Saturday");
    page.tap("Morning");
    page.type("Dee");
    const all = page.lines().join("\n");
    assert.match(all, /Hi, it's Dee\. Can I book a Haircut for Saturday morning\?/, words);
    assert.doesNotMatch(all, /Can I book a Haircut for [^?]*(sunday|monday|tomorrow)/i, words);
    t.mock.timers.reset();
  }
  // Tomorrow tapped, then another open day: the request is for that day alone.
  let page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Tomorrow");
  page.type("Saturday");
  assert.equal(page.lines().at(-2), "What time of day?");
  page.tap("Morning");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for Saturday morning\?/);
  assert.doesNotMatch(page.lines().join("\n"), /Can I book a Haircut for tomorrow/i);
  t.mock.timers.reset();
  // The other day's hours decide the choices: Saturday ends at 2 PM here.
  const shortSat = { ...shop, hours: shop.hours.map((h, i) => (i === 5 ? [540, 840] : h)) };
  page = open(t, thu3pm, shortSat);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Tomorrow");
  page.type("saturday");
  assert.deepEqual(page.choices(), ["Morning", "Afternoon", "First opening"]);
  t.mock.timers.reset();
  // A day and a time typed together finish the step.
  page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Saturday");
  page.type("saturday at 2");
  assert.equal(page.lines().at(-1), "And your first name?");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for saturday at 2\?/);
  t.mock.timers.reset();
  // Saturday tapped, then "today" typed at 6:45 PM: too late, the same as at the day step.
  page = open(t, new Date("2026-12-04T00:45:00Z"));
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Saturday");
  page.type("today");
  assert.deepEqual(page.lines().slice(-3, -1), ["We close at 7 PM today, so it's too late to book for today.", "What day works?"]);
  t.mock.timers.reset();
  // Tomorrow tapped at 3 PM, then "this morning": that is today, and the morning is gone.
  page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Tomorrow");
  page.type("this morning");
  assert.deepEqual(page.lines().slice(-3, -1), ["We're open until 7 PM today.", "What time of day?"]);
  assert.deepEqual(page.choices(), ["Afternoon", "Evening", "First opening"]);
  page.tap("Afternoon");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for this afternoon\?/);
  t.mock.timers.reset();
  // Today tapped, then "right now": one request, with no second question about the time.
  page = open(t);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Today");
  page.type("right now");
  assert.equal(page.lines().at(-1), "And your first name?");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for right now\?/);
});

test("a choice typed out word for word reads the same as the tapped one", (t) => {
  for (const [day, words, reads] of [
    ["Today", "evening", "for this evening"],
    ["Today", "Afternoon", "for this afternoon"],
    ["Tomorrow", "morning", "for tomorrow morning"],
    ["Saturday", "first opening", "for the first opening on Saturday"]
  ]) {
    const typed = open(t);
    typed.tap("Book a time");
    typed.tap("Haircut");
    typed.tap(day);
    typed.type(words);
    typed.type("Dee");
    t.mock.timers.reset();
    const tapped = open(t);
    tapped.tap("Book a time");
    tapped.tap("Haircut");
    tapped.tap(day);
    tapped.tap(words.charAt(0).toUpperCase() + words.slice(1).toLowerCase());
    tapped.type("Dee");
    const sent = (page) => page.lines().find((l) => /Can I book/.test(l));
    assert.ok(sent(typed).includes("Can I book a Haircut " + reads + "?"), day + " " + words + ": " + sent(typed));
    assert.equal(sent(typed), sent(tapped), day + " " + words);
    t.mock.timers.reset();
  }
});

test("a shop with no hours listed still knows which part of today is over", (t) => {
  const noHours = { ...shop, hours: null };
  const thu1pm = new Date("2026-12-03T19:00:00Z"), thu530pm = new Date("2026-12-03T23:30:00Z");
  // 1 PM: the Today buttons have no Morning, and typing it is not booked either.
  for (const words of ["morning", "Morning", "in the morning"]) {
    const page = open(t, thu1pm, noHours);
    page.tap("Book a time");
    page.tap("Haircut");
    page.tap("Today");
    assert.deepEqual(page.choices(), ["Afternoon", "Evening", "First opening"]);
    page.type(words);
    assert.deepEqual(page.lines().slice(-3, -1), ["The morning is over for today.", "What time of day?"], words);
    assert.deepEqual(page.choices(), ["Afternoon", "Evening", "First opening"], words);
    assert.equal(page.lines().some((l) => /first name/.test(l)), false, words + ": no name asked yet");
    page.tap("Afternoon");
    page.type("Dee");
    const all = page.lines().join("\n");
    assert.match(all, /Hi, it's Dee\. Can I book a Haircut for this afternoon\?/, words);
    assert.doesNotMatch(all, /Can I book[^\n]*morning/i, words);
    t.mock.timers.reset();
  }
  // 5:30 PM: the afternoon is gone too.
  let page = open(t, thu530pm, noHours);
  page.tap("Book a time");
  page.tap("Haircut");
  page.tap("Today");
  assert.deepEqual(page.choices(), ["Evening", "First opening"]);
  page.type("afternoon");
  assert.deepEqual(page.lines().slice(-3, -1), ["The afternoon is over for today.", "What time of day?"]);
  assert.deepEqual(page.choices(), ["Evening", "First opening"]);
  t.mock.timers.reset();
  // The same words typed as the day ("this morning") get the same answer.
  for (const words of ["this morning", "today in the morning"]) {
    page = open(t, thu1pm, noHours);
    page.tap("Book a time");
    page.tap("Haircut");
    page.type(words);
    assert.deepEqual(page.lines().slice(-3, -1), ["The morning is over for today.", "What time of day?"], words);
    assert.deepEqual(page.choices(), ["Afternoon", "Evening", "First opening"], words);
    page.tap("Evening");
    page.type("Dee");
    const all = page.lines().join("\n");
    assert.match(all, /Can I book a Haircut for this evening\?/, words);
    assert.doesNotMatch(all, /Can I book[^\n]*morning/i, words);
    t.mock.timers.reset();
  }
  // What can still happen goes through as before: later today, or any part of another day.
  for (const [now, day, words, reads] of [
    [thu1pm, "Today", "afternoon", "for this afternoon"],
    [thu1pm, "Today", "tonight", "for tonight"],
    [thu1pm, "Tomorrow", "morning", "for tomorrow morning"],
    [thu530pm, "Saturday", "afternoon", "for Saturday afternoon"],
    [thu1pm, null, "tomorrow morning", "for tomorrow morning"],
    [thu1pm, null, "saturday morning", "for saturday morning"],
    [thu1pm, null, "this afternoon", "for this afternoon"],
    [new Date("2026-12-03T15:00:00Z"), "Today", "morning", "for this morning"]
  ]) {
    page = open(t, now, noHours);
    page.tap("Book a time");
    page.tap("Haircut");
    if (day) page.tap(day);
    page.type(words);
    assert.equal(page.lines().at(-1), "And your first name?", day + " " + words);
    page.type("Dee");
    assert.ok(page.lines().join("\n").includes("Can I book a Haircut " + reads + "?"), day + " " + words + ": " + page.lines().at(-2));
    t.mock.timers.reset();
  }
});

test("\"right now\" before the shop opens is not booked", (t) => {
  // Thursday opens at 9 AM. At 7 AM nobody is there to take someone right now.
  const thu7am = new Date("2026-12-03T13:00:00Z");
  for (const [tapped, words] of [[null, "right now"], [null, "now"], [null, "Right now please"], ["Today", "right now"], ["Today", "now"], ["Saturday", "right now"]]) {
    const page = open(t, thu7am);
    page.tap("Book a time");
    page.tap("Haircut");
    if (tapped) page.tap(tapped);
    page.type(words);
    assert.deepEqual(page.lines().slice(-3, -1), ["We open at 9 AM today.", "What time of day?"], tapped + " " + words);
    assert.deepEqual(page.choices(), ["Morning", "Afternoon", "Evening", "First opening"], tapped + " " + words);
    assert.equal(page.lines().some((l) => /first name/.test(l)), false, tapped + " " + words + ": no name asked yet");
    page.tap("First opening");
    page.type("Dee");
    const all = page.lines().join("\n");
    assert.match(all, /Hi, it's Dee\. Can I book a Haircut for the first opening today\?/, tapped + " " + words);
    assert.doesNotMatch(all, /Can I book[^\n]*\bnow\b/i, tapped + " " + words);
    t.mock.timers.reset();
  }
  // To the minute: 8:59 is before opening, 9:00 is open.
  let page = open(t, new Date("2026-12-03T14:59:00Z"));
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("right now");
  assert.deepEqual(page.lines().slice(-3, -1), ["We open at 9 AM today.", "What time of day?"]);
  t.mock.timers.reset();
  page = open(t, new Date("2026-12-03T15:00:00Z"));
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("right now");
  assert.equal(page.lines().at(-1), "And your first name?");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for right now\?/);
  t.mock.timers.reset();
  // The time is asked again for today itself: a Thursday that ends at 2 PM has no Evening,
  // and typing it gets today's hours.
  const shortThu = { ...shop, hours: shop.hours.map((h, i) => (i === 3 ? [540, 840] : h)) };
  page = open(t, thu7am, shortThu);
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("right now");
  assert.deepEqual(page.lines().slice(-3, -1), ["We open at 9 AM today.", "What time of day?"]);
  assert.deepEqual(page.choices(), ["Morning", "Afternoon", "First opening"]);
  page.type("evening");
  assert.deepEqual(page.lines().slice(-3, -1), ["We're open today from 9 AM to 2 PM.", "What time of day?"]);
  assert.deepEqual(page.choices(), ["Morning", "Afternoon", "First opening"]);
  t.mock.timers.reset();
  // Before opening, a part of today the shop is open for is still fine.
  page = open(t, thu7am);
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("this morning");
  assert.equal(page.lines().at(-1), "And your first name?");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for this morning\?/);
  t.mock.timers.reset();
  // A shop with no hours on file can't know when it opens, so the words go through.
  page = open(t, thu7am, { ...shop, hours: null });
  page.tap("Book a time");
  page.tap("Haircut");
  page.type("right now");
  page.type("Dee");
  assert.match(page.lines().join("\n"), /Can I book a Haircut for right now\?/);
});
