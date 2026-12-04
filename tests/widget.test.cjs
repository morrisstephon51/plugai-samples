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

function open(t, now = thu3pm) {
  t.mock.timers.enable({ apis: ["Date"], now });
  const root = FD.mount(shop, { open: true }).host.shadow;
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
