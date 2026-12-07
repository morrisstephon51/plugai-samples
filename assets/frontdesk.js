/*! Front Desk by The Plug AI. One file, no server, no tracking.
 *
 * Put it on a shop's site and it answers the questions customers call about
 * (hours, prices, walk-ins, where you are) and turns "can I get in Saturday?"
 * into a text on the shop's phone. It only says what the shop told it. If a
 * fact is missing it says so and points to the phone. It never guesses.
 *
 *   <script src="assets/frontdesk.js"></script>
 *   <script>FrontDesk.mount({ name: "...", phone: "...", hours: [...] })</script>
 *
 * Config (all optional except name):
 *   name, kind ("barber" | "salon" | "braid"), phone, text (a number that can
 *   receive texts), address, area, timezone, hours (7 entries, Monday first,
 *   [openMinute, closeMinute] or null for closed), services ([{name, price,
 *   note}]), staff, walkIns ("yes" | "no" | "both" | your own sentence),
 *   payments, parking, kids, bookingUrl, reviewUrl, extra ([{q: [words],
 *   a: answer}]), sample (true = show what the owner would get, send nothing),
 *   note (a line shown when it first opens), plug (number to text to turn a
 *   sample on), plugText (what that text says).
 */
(function (root) {
  "use strict";

  var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  var SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  var DAY_WORDS = [
    /\bmon(day)?s?\b/, /\btue(s|sday)?s?\b/, /\bwed(nesday)?s?\b/, /\bthu(r|rs|rsday)?s?\b/,
    /\bfri(day)?s?\b/, /\bsat(urday)?s?\b/, /\bsun(day)?s?\b/
  ];
  var GENERIC = { cut: 1, hair: 1, style: 1, service: 1, full: 1 };
  var FILLER = {
    a: 1, an: 1, the: 1, and: 1, or: 1, for: 1, of: 1, to: 1, is: 1, it: 1, do: 1, you: 1, your: 1,
    how: 1, much: 1, what: 1, does: 1, are: 1, can: 1, i: 1, get: 1, my: 1, me: 1, with: 1, on: 1,
    in: 1, at: 1, cost: 1, price: 1, yall: 1, there: 1, have: 1, any: 1, need: 1, want: 1
  };

  // Someone changing a booking they already have. The front desk can't see the
  // shop's book, so it never answers these. Their own words go to the shop.
  var CHANGE = /\b(cancel(s|l?ed|l?ing|l?ations?)?|resched(ule|ules|uled|uling)?|running (late|behind)|(be|im|i am|were|we are) late|late for (my|the|our) (appointment|appt|booking|cut|haircut|time|slot)|cant make it|wont make it|not (going to|gonna) make it|(move|change|push|push back) my (appointment|appt|booking|time|slot))\b/;
  // What the shop charges or expects when someone cancels, runs late or does
  // not show. That is the shop's rule to give, not a change to a booking.
  var POLICY = /\b(fees?|policy|policies|charges?|penalty|penalties)\b/;
  var POLICY_NAMED = /\b(late|no show|missed appointment|cancell?ation) (fees?|policy|policies|charges?|penalty|penalties)\b/;
  var NO_SHOW = /\bno shows?\b/;
  // Weekly hours say nothing about a holiday or one date on the calendar.
  var HOLIDAY = /\b(holidays?|christmas|xmas|thanksgiving|new years?|nye|easter|juneteenth|memorial day|labor day|mlk|independence day|4th of july|fourth of july|july 4th|black friday)\b/;
  var DATE = /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?) \d{1,2}(st|nd|rd|th)?\b|\b(the|on) ([1-9]|[12]\d|3[01])(st|nd|rd|th)\b(?! (st|street|ave|avenue|pl|place|rd|road|blvd|ct|court|dr|drive|and)\b)/;
  var STOP = /^(cancel|stop|never ?mind|nvm|forget it|no thanks|no thank you|quit|exit)$/;
  // The time-of-day choices when the day's hours are not known.
  var PARTS = ["Morning", "Afternoon", "Evening", "First opening"];
  // A typed day that already says when ("this afternoon", "saturday at 2", "right now").
  var TIMED = /\b(morning|afternoon|evening|night|tonight|now|noon|midday|lunch|lunchtime|\d{1,2} ?(am|pm)|\d{1,2} \d{2}|(at|around|about|after|before|by) \d{1,2})\b/;

  // ---------- small helpers

  function digits(v) { return String(v == null ? "" : v).replace(/\D/g, ""); }

  function e164(v) {
    var d = digits(v);
    if (d.length === 10) return "+1" + d;
    if (d.length === 11 && d.charAt(0) === "1") return "+" + d;
    return d ? "+" + d : "";
  }

  function fmtTime(m) {
    var h = Math.floor(m / 60) % 24, mm = m % 60, ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return h + (mm ? ":" + (mm < 10 ? "0" : "") + mm : "") + " " + ap;
  }

  function joinList(a) {
    if (!a || !a.length) return "";
    if (a.length === 1) return a[0];
    return a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  }

  function article(word) { return /^[aeiou]/i.test(word) ? "an" : "a"; }

  // "?&body=" is the form both iPhone and Android accept.
  function smsLink(to, body) { return "sms:" + e164(to) + "?&body=" + encodeURIComponent(body); }
  function telLink(to) { return "tel:" + e164(to); }

  function mapsLink(cfg) {
    return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(cfg.address || cfg.name);
  }

  function reviewLink(cfg) {
    if (cfg.reviewUrl) return cfg.reviewUrl;
    return "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(cfg.name + (cfg.address ? ", " + cfg.address : ""));
  }

  function normalize(text) {
    return (" " + String(text == null ? "" : text).toLowerCase() + " ")
      .replace(/\bwe[‘’']d\b/g, "we would")   // or dropping the apostrophe leaves "wed" = Wednesday
      .replace(/[‘’']/g, "")
      .replace(/[^a-z0-9$]+/g, " ")
      .replace(/ walkins? /g, " walk in ")
      .replace(/ walk ins /g, " walk in ")
      .replace(/ hair cuts? /g, " haircut ")
      .replace(/ y all /g, " yall ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function stem(w) { return w.length > 3 ? w.replace(/s$/, "") : w; }

  function words(text) {
    return normalize(text).split(" ").filter(Boolean).map(stem);
  }

  // ---------- time

  // Day (0 = Monday) and minute of the day in the shop's own time zone.
  function clock(cfg, date) {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: cfg.timezone || "America/Chicago",
      weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(date || new Date());
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return { day: SHORT.indexOf(o.weekday), mins: (parseInt(o.hour, 10) % 24) * 60 + parseInt(o.minute, 10) };
  }

  function status(cfg, date) {
    var h = cfg.hours;
    if (!h) return { known: false, open: false, short: "Front desk", text: "" };
    var c = clock(cfg, date), t = h[c.day];
    if (t && c.mins >= t[0] && c.mins < t[1]) {
      return { known: true, open: true, short: "Open until " + fmtTime(t[1]), text: "We're open now until " + fmtTime(t[1]) + "." };
    }
    for (var k = 0; k <= 7; k++) {
      var j = (c.day + k) % 7, x = h[j];
      if (!x || (k === 0 && c.mins >= x[0])) continue;
      var when = k === 0 ? "today" : k === 1 ? "tomorrow" : DAYS[j];
      return {
        known: true, open: false,
        short: "Closed. Opens " + (k === 0 ? "" : k === 1 ? "tomorrow " : SHORT[j] + " ") + fmtTime(x[0]),
        text: "We're closed right now. We open " + when + " at " + fmtTime(x[0]) + "."
      };
    }
    return { known: true, open: false, short: "Closed", text: "We're closed right now." };
  }

  function hoursFor(cfg, day) {
    var t = cfg.hours && cfg.hours[day];
    return t ? fmtTime(t[0]) + " to " + fmtTime(t[1]) : null;
  }

  function daysAsked(n, cfg, date) {
    var c = clock(cfg, date), out = [];
    if (/\b(today|tonight|now)\b/.test(n)) out.push(c.day);
    if (/\bday after tomorrow\b/.test(n)) out.push((c.day + 2) % 7);
    else if (/\btomorrow\b/.test(n)) out.push((c.day + 1) % 7);
    if (/\bweekends?\b/.test(n)) out.push(5, 6);
    DAY_WORDS.forEach(function (re, i) { if (re.test(n) && out.indexOf(i) < 0) out.push(i); });
    return out;
  }

  // The next few days someone could still come in, starting today.
  function dayOptions(cfg, date) {
    var c = clock(cfg, date), out = [];
    for (var k = 0; k < 7 && out.length < 5; k++) {
      var j = (c.day + k) % 7, t = cfg.hours ? cfg.hours[j] : [0, 1440];
      if (!t || (k === 0 && c.mins >= t[1] - 30)) continue;
      out.push({ label: k === 0 ? "Today" : k === 1 ? "Tomorrow" : DAYS[j], day: j });
    }
    return out;
  }

  // nowMins: the minute of the day right now, when the day asked about is today.
  // Leave it out for any other day.
  function timeOptions(cfg, day, nowMins) {
    var t = (cfg.hours && cfg.hours[day]) || [0, 1440], out = [];
    var from = Math.max(t[0], nowMins == null ? 0 : nowMins);
    if (from < 720) out.push("Morning");
    if (from < 1020 && t[1] > 720) out.push("Afternoon");
    if (t[1] > 1020) out.push("Evening");
    out.push("First opening");
    return out;
  }

  // The part of the day a typed answer names, as the choice it matches.
  function partAsked(n) {
    return /\bmorning\b/.test(n) ? "Morning"
      : /\bafternoon\b/.test(n) ? "Afternoon"
      : /\b(evening|tonight|night)\b/.test(n) ? "Evening" : null;
  }

  // ---------- services

  function findServices(cfg, text) {
    var asked = words(text).filter(function (w) { return !FILLER[w]; });
    if (!asked.length || !cfg.services) return [];
    var scored = cfg.services.map(function (s) {
      var name = words(s.name), note = words(s.note || ""), score = 0, hit = 0;
      asked.forEach(function (w) {
        if (name.indexOf(w) >= 0) { score += GENERIC[w] ? 0.5 : 2; hit++; }
        else if (note.indexOf(w) >= 0) score += 1;
      });
      // "haircut" should mean Haircut, not Haircut & beard: prefer the name it covers most of.
      return { s: s, score: score + (name.length ? hit / name.length / 10 : 0) };
    }).filter(function (x) { return x.score > 0; });
    if (!scored.length) return [];
    var top = Math.max.apply(null, scored.map(function (x) { return x.score; }));
    return scored.filter(function (x) { return x.score >= top; }).slice(0, 3).map(function (x) { return x.s; });
  }

  // True when the text names something on the menu (not just a word from a description).
  function namesService(cfg, text) {
    var asked = words(text).filter(function (w) { return !FILLER[w] && !GENERIC[w]; });
    return (cfg.services || []).some(function (s) {
      var name = words(s.name);
      return asked.some(function (w) { return name.indexOf(w) >= 0; });
    });
  }

  // The words left once any menu item the text names in full is taken out, so
  // a service called "Barber cut" is not read as a question about the barbers.
  function withoutServices(cfg, text) {
    var left = words(text);
    (cfg.services || []).forEach(function (s) {
      var name = words(s.name).filter(function (w) { return !FILLER[w]; });
      if (name.length && name.every(function (w) { return left.indexOf(w) >= 0; })) {
        left = left.filter(function (w) { return name.indexOf(w) < 0; });
      }
    });
    return left.join(" ");
  }

  // "12/24" style dates. 24/7 is not one.
  function slashDate(raw) {
    var m = /(^|[^\d\/])(\d{1,2})\/(\d{1,2})(?![\d\/])/.exec(String(raw));
    return !!m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31;
  }

  function priced(cfg) {
    return (cfg.services || []).filter(function (s) { return s.price; });
  }

  // ---------- what gets sent, and how

  function channel(cfg) {
    if (cfg.sample) return "preview";
    if (cfg.text) return "sms";
    if (cfg.phone) return "call";
    return "none";
  }

  // Buttons that get a message to the shop by whatever route this shop has.
  function sendActions(cfg, body, label) {
    var ch = channel(cfg), out = [];
    if (ch === "preview") {
      out.push({ preview: body });
      if (cfg.plug) {
        out.push({
          label: "Text Stefan to turn this on", primary: true,
          href: smsLink(cfg.plug, cfg.plugText || "I want the front desk for " + cfg.name + ".")
        });
      }
    } else if (ch === "sms") {
      out.push({ preview: body });
      out.push({ label: label || "Send it to the shop", href: smsLink(cfg.text, body), primary: true });
    } else if (ch === "call") {
      out.push({ label: "Call " + cfg.phone, href: telLink(cfg.phone), primary: true });
    }
    return out;
  }

  function contactActions(cfg) {
    var out = [];
    if (cfg.sample) return out;
    if (cfg.text) out.push({ label: "Text the shop", href: smsLink(cfg.text, "Hi, I have a question. Sent from the " + cfg.name + " website."), primary: true });
    if (cfg.phone) out.push({ label: "Call " + cfg.phone, href: telLink(cfg.phone), primary: !cfg.text });
    return out;
  }

  function whenPhrase(dayLabel, time) {
    // "Tomorrow" picked, then a time typed in ("Tomorrow around 2"), reads lower case mid-sentence too.
    var day = String(dayLabel).replace(/^(today|tomorrow)\b/i, function (m) { return m.toLowerCase(); });
    if (!time) return "for " + day;
    var t = time.toLowerCase();
    if (t === "first opening") return "for the first opening " + (day === "today" || day === "tomorrow" ? day : "on " + day);
    if (day === "today") return t === "evening" ? "for this evening" : "for this " + t;
    return "for " + day + " " + t;
  }

  function bookingText(cfg, r) {
    var what = r.service && !/^not sure/i.test(r.service) ? article(r.service) + " " + r.service : "a time";
    return "Hi, it's " + (r.name || "a customer") + ". Can I book " + what + " " +
      whenPhrase(r.day || "today", r.time) + "? Sent from the " + cfg.name + " website.";
  }

  function questionText(cfg, q) {
    var t = String(q).trim();
    if (!/[.?!]$/.test(t)) t += ".";
    return "Hi, I have a question: " + t + " Sent from the " + cfg.name + " website.";
  }

  function changeText(cfg, said) {
    var t = String(said).trim().replace(/\s+/g, " ");
    t = t.charAt(0).toUpperCase() + t.slice(1);
    if (!/[.?!]$/.test(t)) t += ".";
    return "Hi. " + t + " Sent from the " + cfg.name + " website.";
  }

  // One-tap texts the owner sends from their own phone.
  function ownerTexts(cfg, first) {
    var hi = first ? "Hi " + first + ", " : "Hi, ";
    return {
      missed: hi + "this is " + cfg.name + ". Sorry we missed your call. We were with a client. What can we do for you?" +
        (cfg.bookingUrl ? " You can also book here: " + cfg.bookingUrl : ""),
      review: hi + "thanks for coming in to " + cfg.name + ". If you have a minute, a Google review helps a small shop a lot: " + reviewLink(cfg),
      rebook: hi + "it's " + cfg.name + ". It's about time for your next visit. " +
        (cfg.bookingUrl ? "Book here: " + cfg.bookingUrl : "Text back a day and time that works for you.")
    };
  }

  // ---------- answers

  function missing(cfg, what) {
    if (cfg.sample) {
      return {
        text: "This is a sample, so " + what + " not filled in yet. Your real front desk answers this from what you tell us.",
        actions: []
      };
    }
    return {
      text: "I don't have " + what.replace(/ (is|are)$/, "") + " here, and I'd rather not guess. The shop will tell you.",
      actions: contactActions(cfg)
    };
  }

  function answerHours(cfg, n, date) {
    if (!cfg.hours) return missing(cfg, "the hours are");
    var st = status(cfg, date), c = clock(cfg, date), asked = daysAsked(n, cfg, date);
    var book = [{ label: "Book a time", flow: "book" }];
    if (asked.length) {
      var lines = asked.map(function (d) {
        var h = hoursFor(cfg, d), label = d === c.day ? "today" : DAYS[d];
        return h ? "We're open " + label + " from " + h + "." : "We're closed " + label + ".";
      });
      // "Open now?" and "open today?" get the live answer, not just today's posted hours.
      if (asked.length === 1 && asked[0] === c.day) {
        var later = cfg.hours[c.day] && c.mins < cfg.hours[c.day][0];
        lines = [st.text + (later ? " Today's hours are " + hoursFor(cfg, c.day) + "." : "")];
      }
      return { text: lines.join("\n"), actions: book };
    }
    if (/\b(hours?|schedule|week|days|every day)\b/.test(n)) {
      var week = DAYS.map(function (d, i) { return SHORT[i] + "  " + (hoursFor(cfg, i) || "Closed"); });
      return { text: st.text + "\n" + week.join("\n"), actions: book };
    }
    var today = hoursFor(cfg, c.day);
    return { text: st.text + (today && !st.open ? " Today's hours are " + today + "." : ""), actions: book };
  }

  function answerPrice(cfg, raw) {
    var hits = findServices(cfg, raw), withPrice = hits.filter(function (s) { return s.price; });
    var book = [{ label: "Book a time", flow: "book" }];
    if (withPrice.length) {
      return { text: withPrice.map(function (s) { return s.name + " is " + s.price + "."; }).join("\n"), actions: book };
    }
    if (hits.length) return missing(cfg, "the price for " + hits[0].name + " is");
    var all = priced(cfg);
    if (all.length) {
      return { text: all.slice(0, 10).map(function (s) { return s.name + "  " + s.price; }).join("\n"), actions: book };
    }
    return missing(cfg, "prices are");
  }

  function answerServices(cfg, raw) {
    var list = cfg.services || [];
    if (!list.length) return missing(cfg, "the menu is");
    var hits = findServices(cfg, raw), book = [{ label: "Book a time", flow: "book" }];
    if (hits.length) {
      return {
        text: hits.map(function (s) { return "Yes. " + s.name + (s.price ? " is " + s.price : " is on the menu") + "." + (s.note ? " " + s.note : ""); }).join("\n"),
        actions: book
      };
    }
    return {
      text: "Here's the menu:\n" + list.slice(0, 10).map(function (s) { return s.name + (s.price ? "  " + s.price : ""); }).join("\n"),
      actions: book
    };
  }

  function answerWalkIns(cfg) {
    var w = cfg.walkIns;
    if (!w) return missing(cfg, "the walk-in policy is");
    var text = w === "yes" ? "Yes, walk-ins are welcome. Come through."
      : w === "no" ? "We work by appointment, so book ahead."
      : w === "both" ? "Walk-ins are welcome. Booking ahead gets you in the chair faster."
      : w;
    return { text: text, actions: [{ label: "Book a time", flow: "book" }] };
  }

  function answerChange(cfg, raw) {
    var ch = channel(cfg), cant = "I can't see or change bookings from here. ";
    return {
      text: cant + (ch === "preview" ? "On your real site I'd send this to your phone, like this:"
        : ch === "sms" ? "Send this to the shop, and add your name and the time you had."
        : ch === "call" ? "Call the shop and they'll sort it out."
        : "The shop will sort it out."),
      actions: sendActions(cfg, changeText(cfg, raw), "Send it to the shop")
    };
  }

  function answerPolicy(cfg, raw) {
    var ch = channel(cfg);
    return {
      text: "I don't have the shop's policy on that, and I'd rather not guess. " +
        (ch === "preview" ? "On your real site I'd send the question to your phone, like this:"
        : ch === "sms" ? "Send it to the shop and they'll answer you directly."
        : ch === "call" ? "Call the shop and they'll tell you."
        : "The shop will tell you."),
      actions: sendActions(cfg, questionText(cfg, raw), "Text your question")
    };
  }

  function custom(cfg, n) {
    var list = cfg.extra || [];
    for (var i = 0; i < list.length; i++) {
      var keys = list[i].q || [];
      for (var k = 0; k < keys.length; k++) {
        var key = normalize(keys[k]);
        if (key && (" " + n + " ").indexOf(" " + key + " ") >= 0) return list[i].a;
      }
    }
    return null;
  }

  function reply(cfg, raw, date) {
    var n = normalize(raw), a;
    function out(intent, r) { r.intent = intent; r.actions = r.actions || []; return r; }

    if (!n) return out("empty", { text: "Ask me about hours, prices or booking." });

    a = custom(cfg, n);
    if (a) return out("custom", { text: a });

    if (/\b(park|parking)\b/.test(n)) {
      return out("parking", cfg.parking ? { text: cfg.parking, actions: [{ label: "Get directions", href: mapsLink(cfg) }] } : missing(cfg, "parking details are"));
    }
    if (POLICY_NAMED.test(n) || ((CHANGE.test(n) || NO_SHOW.test(n)) && POLICY.test(n))) return out("policy", answerPolicy(cfg, raw));
    if (CHANGE.test(n)) return out("change", answerChange(cfg, raw));
    if (/\b(walk in|do i need an? appointment|do i (need|have) to (book|make)|appointment only|by appointment|without an appointment|no appointment|the wait|busy)\b/.test(n)) {
      return out("walkins", answerWalkIns(cfg));
    }
    if (/\b(book|booking|schedule|reserve|appointment|appt|get in|squeeze|slot|availability|available|openings?)\b/.test(n)) {
      return out("book", { text: "", actions: [], flow: "book" });
    }
    if (/\$|\b(prices?|pricing|costs?|how much|charge|rates?|fee|cheap|expensive)\b/.test(n)) {
      return out("price", answerPrice(cfg, raw));
    }
    var gift = /\bgift (cards?|certificates?)\b/.test(n);
    if (!gift && /\b(pay|payment|payments|cash|cards?|credit|debit|cashapp|zelle|venmo|apple pay)\b/.test(n)) {
      return out("pay", cfg.payments && cfg.payments.length
        ? { text: "We take " + joinList(cfg.payments) + "." }
        : missing(cfg, "payment options are"));
    }
    if (/\b(open|close|closed|closing|hours?|today|tonight|tomorrow|late|early|what time|when|weekends?|schedule)\b/.test(n) || daysAsked(n, cfg, date).length) {
      if (HOLIDAY.test(n)) return out("holiday", missing(cfg, "holiday hours are"));
      if (DATE.test(n) || slashDate(raw)) return out("holiday", missing(cfg, "hours for that date are"));
      return out("hours", answerHours(cfg, n, date));
    }
    if (/\b(where|address|located|location|directions|map|find you|how do i get)\b/.test(n)) {
      return out("where", cfg.address
        ? { text: "We're at " + cfg.address + (cfg.area ? ", in " + cfg.area : "") + ".", actions: [{ label: "Get directions", href: mapsLink(cfg), primary: true }] }
        : missing(cfg, "the address is"));
    }
    if (/\b(real person|human|speak|talk|owner|manager|someone|call|phone|number)\b/.test(n)) {
      return out("human", cfg.phone
        ? { text: "You can reach the shop at " + cfg.phone + ".", actions: cfg.sample ? [{ label: "Call " + cfg.phone, href: telLink(cfg.phone) }] : contactActions(cfg) }
        : missing(cfg, "a phone number is"));
    }
    if (/\b(kids?|child|children|son|daughter|toddler|baby|boys?|girls?)\b/.test(n)) {
      var kid = findServices(cfg, "kids");
      if (kid.length) return out("kids", { text: "Yes, we do. " + kid[0].name + (kid[0].price ? " is " + kid[0].price + "." : " is on the menu."), actions: [{ label: "Book a time", flow: "book" }] });
      if (cfg.kids === true) return out("kids", { text: "Yes, kids are welcome.", actions: [{ label: "Book a time", flow: "book" }] });
      if (cfg.kids === false) return out("kids", { text: "We don't take kids right now." });
      return out("kids", missing(cfg, "anything about kids is"));
    }
    if (/\b(who|barbers?|stylists?|braiders?|staff|team)\b/.test(withoutServices(cfg, raw))) {
      return out("staff", cfg.staff && cfg.staff.length
        ? { text: "You can ask for " + joinList(cfg.staff) + ".", actions: [{ label: "Book a time", flow: "book" }] }
        : missing(cfg, "the team list is"));
    }
    if (namesService(cfg, raw) || /\b(services?|menu|offer|do you do|do yall do|can you do|what do you do)\b/.test(n)) {
      return out("services", answerServices(cfg, raw));
    }
    if (/\b(reviews?|rating|stars|feedback)\b/.test(n)) {
      return out("review", { text: "Thank you. Reviews help a small shop a lot.", actions: [{ label: "Leave a Google review", href: reviewLink(cfg), primary: true }] });
    }
    if (/\b(thanks|thank you|thx|appreciate)\b/.test(n)) return out("thanks", { text: "Anytime. See you at the shop." });
    if (/^(hi|hey|hello|yo|sup|good (morning|afternoon|evening)|whats up|wassup|happy holidays?|merry christmas)\b/.test(n)) {
      return out("hello", { text: "Hey. Ask me about hours, prices or booking." });
    }

    var ask = questionText(cfg, raw);
    return out("unknown", {
      text: cfg.sample
        ? "I don't want to guess on that one. On your real site I'd send the question to your phone, like this:"
        : cfg.text ? "I don't want to guess on that one. Send it to the shop and they'll answer you directly."
        : "I don't want to guess on that one. The shop will know.",
      actions: sendActions(cfg, ask, "Text your question")
    });
  }

  // Someone part way through booking types a question ("how much is a lining?")
  // instead of picking a button. Returns the answer when the text is a question
  // the front desk can answer, or null when it reads as their answer to the
  // booking step ("Saturday", "a fade", "can I come at 3?").
  // nameStep: they were asked for a first name, so only a plain question
  // counts. "Cash" and "Price" are names.
  function sideQuestion(cfg, raw, date, nameStep) {
    var r = reply(cfg, raw, date);
    if (r.flow || r.intent === "unknown" || r.intent === "empty") return null;
    if (r.intent === "change" || r.intent === "policy") return r;
    if (r.intent === "price" && !nameStep) return r;
    var n = normalize(raw);
    var asks = /\?\s*$/.test(String(raw)) ||
      /^(what|whats|when|where|who|how|do|does|are|is|can|could|will|which) /.test(n + " ");
    return asks ? r : null;
  }

  // ---------- reading a Plug AI sample-site record (shops.json)

  function fromSample(s, opts) {
    opts = opts || {};
    var fd = s.fd || {}, prices = fd.prices || {};
    return {
      name: s.n,
      kind: s.th,
      phone: s.ph,
      text: fd.text || "",
      address: s.ad ? s.ad + ", " + (s.ct || "Chicago, IL") : "",
      area: s.nb || "",
      timezone: s.tz || "America/Chicago",
      hours: s.hm || null,
      services: (s.sv || []).map(function (i) { return { name: i[0], note: i[1], price: prices[i[0]] || "" }; }),
      staff: s.sf || [],
      walkIns: fd.walkIns || "",
      payments: fd.payments || [],
      parking: fd.parking || "",
      kids: fd.kids,
      bookingUrl: fd.book || "",
      reviewUrl: fd.review || "",
      extra: fd.extra || [],
      sample: !fd.live,
      plug: opts.plug || ""
    };
  }

  // ---------- the widget

  var CSS = [
    ":host{all:initial;position:fixed;right:calc(16px + env(safe-area-inset-right,0px));bottom:calc(16px + var(--fd-lift,0px) + env(safe-area-inset-bottom,0px));z-index:2147483000;",
    "--b:var(--card,#17171a);--i:var(--ink,#f5f3ef);--m:var(--muted,#a9a7a2);--a:var(--accent,#d72631);--ai:var(--accent-ink,#fff);--l:var(--line,#2c2c31);--r:var(--radius,10px);",
    "font-family:var(--body,system-ui,-apple-system,'Segoe UI',sans-serif);font-size:16px;line-height:1.45;color:var(--i);-webkit-font-smoothing:antialiased}",
    "*{box-sizing:border-box;margin:0;padding:0}",
    "button,input{font:inherit;color:inherit}",
    "button{cursor:pointer}",
    ":focus-visible{outline:3px solid var(--a);outline-offset:2px}",
    ".dot{width:9px;height:9px;border-radius:50%;background:#9aa0a6;flex:none}",
    ".dot.on{background:#2ecc71;box-shadow:0 0 0 4px rgba(46,204,113,.22)}",
    ".launch{display:inline-flex;align-items:center;gap:10px;min-height:50px;padding:0 20px;border:0;border-radius:999px;background:var(--i);color:var(--b);font-weight:650;box-shadow:0 10px 30px rgba(0,0,0,.35);transition:transform .15s ease}",
    ".launch:active{transform:scale(.97)}",
    ".launch[hidden],.panel[hidden]{display:none}",
    ".panel:focus{outline:none}",
    ".panel{position:fixed;right:16px;bottom:16px;width:min(384px,calc(100vw - 32px));height:min(620px,calc(100vh - 32px));display:flex;flex-direction:column;background:var(--b);color:var(--i);border:1px solid var(--l);border-radius:calc(var(--r) + 10px);box-shadow:0 24px 70px rgba(0,0,0,.45);overflow:hidden}",
    ".head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 12px 14px 18px;border-bottom:1px solid var(--l)}",
    ".head h2{font-size:17px;font-weight:700;line-height:1.2}",
    ".st{display:flex;align-items:center;gap:8px;margin-top:4px;font-size:13.5px;color:var(--m)}",
    ".x{width:44px;height:44px;border:0;border-radius:50%;background:transparent;font-size:26px;line-height:1;color:var(--m)}",
    ".x:hover{color:var(--i)}",
    ".log{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:16px 14px 6px;display:flex;flex-direction:column;gap:10px}",
    ".msg{max-width:88%;padding:11px 14px;border-radius:16px;white-space:pre-line;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}",
    ".bot{align-self:flex-start;background:color-mix(in srgb,var(--i) 9%,var(--b));border-bottom-left-radius:5px}",
    ".me{align-self:flex-end;background:var(--a);color:var(--ai);border-bottom-right-radius:5px}",
    ".note{align-self:stretch;max-width:none;font-size:13.5px;color:var(--m);border:1px dashed var(--l);border-radius:12px;padding:10px 12px}",
    ".quote{align-self:flex-start;max-width:88%;border-left:3px solid var(--a);padding:6px 0 6px 12px;font-size:15px;color:var(--i)}",
    ".quote small{display:block;margin-bottom:4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--m)}",
    ".acts{display:flex;flex-wrap:wrap;gap:8px;align-self:flex-start;max-width:100%}",
    ".act{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border-radius:var(--r);border:1.5px solid var(--l);background:transparent;color:var(--i);font-weight:600;font-size:15px;text-decoration:none}",
    ".act:hover{border-color:var(--i)}",
    ".act.pri{background:var(--a);border-color:var(--a);color:var(--ai)}",
    ".act[disabled]{opacity:.45;cursor:default}",
    ".act.picked{opacity:1;border-color:var(--a);color:var(--i)}",
    ".chips{display:flex;gap:8px;padding:10px 14px;overflow-x:auto;scrollbar-width:none;border-top:1px solid var(--l)}",
    ".chips::-webkit-scrollbar{display:none}",
    ".chip{flex:none;min-height:40px;padding:0 14px;border-radius:999px;border:1.5px solid var(--l);background:transparent;font-size:14.5px;font-weight:550;white-space:nowrap}",
    ".chip:hover{border-color:var(--i)}",
    ".ask{display:flex;gap:8px;padding:0 14px 12px}",
    ".ask input{flex:1;min-width:0;min-height:48px;padding:0 14px;border-radius:var(--r);border:1.5px solid var(--l);background:transparent;font-size:16px}",
    ".ask input::placeholder{color:var(--m)}",
    ".ask button{min-height:48px;padding:0 18px;border:0;border-radius:var(--r);background:var(--a);color:var(--ai);font-weight:650}",
    ".by{padding:0 14px 12px;font-size:12px;color:var(--m);text-align:center}",
    ".by a{color:inherit}",
    "@media (max-width:560px){.panel{left:0;right:0;bottom:0;width:auto;height:min(84vh,660px);height:min(84dvh,660px);border-radius:20px 20px 0 0;border-width:1px 0 0;padding-bottom:env(safe-area-inset-bottom,0px)}}",
    "@media (prefers-reduced-motion:reduce){.launch{transition:none}}"
  ].join("");

  function mount(cfg, opts) {
    opts = opts || {};
    var doc = root.document;
    if (!doc || !cfg || !cfg.name) return null;
    var old = doc.getElementById("front-desk");
    if (old) old.remove();

    var host = doc.createElement("div");
    host.id = "front-desk";
    var sh = host.attachShadow({ mode: "open" });

    function el(tag, cls, text) {
      var n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }

    var style = el("style", null, CSS);
    var st = status(cfg);

    var launch = el("button", "launch");
    launch.type = "button";
    launch.setAttribute("aria-expanded", "false");
    launch.setAttribute("aria-controls", "fd-panel");
    launch.appendChild(el("span", "dot" + (st.open ? " on" : "")));
    launch.appendChild(el("span", null, "Ask the front desk"));

    var panel = el("section", "panel");
    panel.id = "fd-panel";
    panel.hidden = true;
    panel.tabIndex = -1;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Front desk at " + cfg.name);

    var head = el("div", "head"), headText = el("div");
    headText.appendChild(el("h2", null, cfg.name));
    var stLine = el("div", "st");
    stLine.appendChild(el("span", "dot" + (st.open ? " on" : "")));
    stLine.appendChild(el("span", null, st.short));
    headText.appendChild(stLine);
    var close = el("button", "x", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close the front desk");
    head.appendChild(headText);
    head.appendChild(close);

    var log = el("div", "log");
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");

    var chips = el("div", "chips");
    var form = el("form", "ask");
    var input = el("input");
    input.type = "text";
    input.autocomplete = "off";
    input.enterKeyHint = "send";
    input.setAttribute("aria-label", "Ask the front desk a question");
    var ASK = "Ask about hours, prices, booking";
    input.placeholder = ASK;
    var send = el("button", null, "Send");
    send.type = "submit";
    form.appendChild(input);
    form.appendChild(send);

    panel.appendChild(head);
    panel.appendChild(log);
    panel.appendChild(chips);
    panel.appendChild(form);
    if (opts.credit !== false) {
      var by = el("div", "by", "Front Desk by ");
      var link = el("a", null, "The Plug AI");
      link.href = opts.creditUrl || "https://theplugai.info";
      link.target = "_blank";
      link.rel = "noopener";
      by.appendChild(link);
      panel.appendChild(by);
    }

    sh.appendChild(style);
    sh.appendChild(launch);
    sh.appendChild(panel);
    doc.body.appendChild(host);

    // ----- conversation

    var flow = null, greeted = false, openRow = null;

    function scroll() { log.scrollTop = log.scrollHeight; }

    function say(text, cls) {
      if (!text) return null;
      var m = el("div", "msg " + (cls || "bot"), text);
      log.appendChild(m);
      scroll();
      return m;
    }

    function actions(list) {
      if (!list || !list.length) return;
      var row = null;
      list.forEach(function (a) {
        if (a.preview) {
          var q = el("div", "quote");
          q.appendChild(el("small", null, cfg.sample ? "The text you'd get" : "Your message"));
          q.appendChild(doc.createTextNode(a.preview));
          log.appendChild(q);
          row = null;
          return;
        }
        if (!row) { row = el("div", "acts"); log.appendChild(row); }
        var b;
        if (a.href) {
          b = el("a", "act" + (a.primary ? " pri" : ""), a.label);
          b.href = a.href;
          if (/^https?:/.test(a.href)) { b.target = "_blank"; b.rel = "noopener"; }
        } else {
          b = el("button", "act" + (a.primary ? " pri" : ""), a.label);
          b.type = "button";
          b.addEventListener("click", function () { hear(a.label); startBooking(); });
        }
        row.appendChild(b);
      });
      scroll();
    }

    // Only the newest set of choices can be tapped. Older ones are switched off
    // when the booking moves on or stops, so a late tap can't land on a step
    // that is no longer there.
    function retire() {
      if (!openRow) return;
      Array.prototype.forEach.call(openRow.children, function (c) { c.disabled = true; });
      openRow = null;
    }

    function options(list, onPick) {
      retire();
      var row = el("div", "acts");
      openRow = row;
      list.forEach(function (label) {
        var b = el("button", "act", label);
        b.type = "button";
        b.addEventListener("click", function () {
          if (openRow !== row || !flow) return;
          retire();
          b.classList.add("picked");
          hear(label);
          onPick(label);
        });
        row.appendChild(b);
      });
      log.appendChild(row);
      scroll();
    }

    function hear(text) { say(text, "me"); }

    function respond(text) {
      var r = reply(cfg, text);
      if (r.flow === "book") return startBooking();
      say(r.text);
      actions(r.actions);
    }

    function endFlow() { flow = null; retire(); input.placeholder = ASK; }

    function startBooking() {
      endFlow();
      if (cfg.bookingUrl && !cfg.sample) {
        say("You can book online any time.");
        var row = el("div", "acts");
        var go = el("a", "act pri", "Book online");
        go.href = cfg.bookingUrl; go.target = "_blank"; go.rel = "noopener";
        var alt = el("button", "act", "Ask for a time by text");
        alt.type = "button";
        alt.addEventListener("click", function () { alt.disabled = true; hear("Ask for a time by text"); askService(); });
        row.appendChild(go);
        row.appendChild(alt);
        log.appendChild(row);
        scroll();
        return;
      }
      askService();
    }

    function askService() {
      flow = { step: "service" };
      var names = (cfg.services || []).slice(0, 8).map(function (s) { return s.name; });
      if (!names.length) return askDay();
      say("What do you need?");
      options(names.concat(["Not sure yet"]), function (v) { flow.service = v; askDay(); });
    }

    function askDay() {
      flow = flow || {};
      flow.step = "day";
      var days = dayOptions(cfg);
      say("What day works?");
      options(days.map(function (d) { return d.label; }), function (v) {
        flow.day = v;
        var hit = days.filter(function (d) { return d.label === v; })[0];
        askTime(hit ? hit.day : null, v === "Today");
      });
    }

    function askTime(day, today) {
      flow.step = "time";
      flow.dayIndex = day;
      flow.today = !!today;
      say("What time of day?");
      options(day == null ? PARTS : timeOptions(cfg, day, today ? clock(cfg).mins : null), function (v) {
        flow.time = v;
        askName();
      });
    }

    function askName() {
      retire();
      flow.step = "name";
      say("And your first name?");
      input.placeholder = "Your first name";
      input.focus();
    }

    function finishBooking() {
      var body = bookingText(cfg, flow), ch = channel(cfg);
      endFlow();
      say(ch === "sms" ? "Got it. Tap send and this goes straight to the shop's phone."
        : ch === "preview" ? "Got it. On your real site, this lands on your phone as a text."
        : ch === "call" ? "Got it. Call the shop and they'll get you in."
        : "Got it.");
      if (ch === "call") {
        var q = el("div", "quote");
        q.appendChild(el("small", null, "Tell them"));
        q.appendChild(doc.createTextNode(body.replace(/ Sent from the .* website\.$/, "")));
        log.appendChild(q);
      }
      actions(sendActions(cfg, body, "Send it to the shop"));
    }

    // The words name a part of the day ("evening") the shop is not open for on
    // that day, or one that is already over today. Says why, so the time can be
    // asked again. With no hours on file, only the clock can rule a part out.
    function wrongPart(n, day, today, label) {
      var t = day == null || !cfg.hours ? null : cfg.hours[day], part = partAsked(n), c = clock(cfg);
      if (day == null || (cfg.hours && !t) || !part) return false;
      if (timeOptions(cfg, day, today ? c.mins : null).indexOf(part) >= 0) return false;
      say(!t ? "The " + part.toLowerCase() + " is over for today."
        : today && c.mins >= t[0] ? "We're open until " + fmtTime(t[1]) + " today."
        : "We're open " + label + " from " + hoursFor(cfg, day) + ".");
      return true;
    }

    // A day typed in gets the same care as a tapped one: a day the shop is
    // closed is not booked, today is not booked once it is too late, and the
    // time of day has to be one the shop is open for.
    function typedDay(text) {
      var n = normalize(text), c = clock(cfg), asked = daysAsked(n, cfg);
      // "This afternoon" means today without saying the word.
      var soon = /\bthis (morning|afternoon|evening)\b/.test(n);
      if (soon && !asked.length) asked = [c.day];
      var one = asked.length === 1 ? asked[0] : null;
      var today = one === c.day && (soon || /\b(today|tonight|now)\b/.test(n));
      var tomorrow = !today && one === (c.day + 1) % 7 && /\btomorrow\b/.test(n);
      var label = today ? "today" : tomorrow ? "tomorrow" : one == null ? "" : DAYS[one];
      if (cfg.hours && asked.length) {
        var shut = asked.filter(function (d) { return !cfg.hours[d]; });
        if (shut.length === asked.length) {
          say("We're closed " + (label || joinList(shut.map(function (d) { return DAYS[d]; }))) + ".");
          return askDay();
        }
        var t = one == null ? null : cfg.hours[one];
        // The same cut-off the Today button has: half an hour before closing.
        if (today && c.mins >= t[1] - 30) {
          say(c.mins >= t[1] ? "We closed at " + fmtTime(t[1]) + " today."
            : "We close at " + fmtTime(t[1]) + " today, so it's too late to book for today.");
          return askDay();
        }
        // "Right now" before the doors open: say when they do, and ask the time again.
        if (today && /\bnow\b/.test(n) && c.mins < t[0]) {
          say("We open at " + fmtTime(t[0]) + " today.");
          flow.day = "Today";
          return askTime(one, true);
        }
      }
      if (one != null && wrongPart(n, one, today, label)) {
        flow.day = today ? "Today" : tomorrow ? "Tomorrow" : DAYS[one];
        return askTime(one, today);
      }
      flow.day = text;
      // The time came with the day ("this afternoon"), so it isn't asked again.
      if (TIMED.test(n)) { flow.time = null; return askName(); }
      if (one == null) return askTime(null);
      askTime(one, today);
    }

    // Words typed where a time of day was asked for, after a day is picked.
    function typedTime(text) {
      var n = normalize(text), day = flow.dayIndex;
      // A day typed here ("actually Sunday") is a new answer to "What day
      // works?", so it gets every check a typed day gets.
      if (daysAsked(n, cfg).length || /\bthis (morning|afternoon|evening)\b/.test(n)) return typedDay(text);
      var label = flow.today ? "today" : /^tomorrow$/i.test(flow.day) ? "tomorrow" : DAYS[day];
      if (wrongPart(n, day, flow.today, label)) return askTime(day, flow.today);
      // A choice typed out word for word is the same as tapping it.
      var offered = day == null ? PARTS : timeOptions(cfg, day, flow.today ? clock(cfg).mins : null);
      var pick = offered.filter(function (o) { return o.toLowerCase() === n; })[0];
      if (pick) flow.time = pick;
      else { flow.time = null; flow.day = flow.day + " " + text; }
      askName();
    }

    function flowInput(text) {
      // "Never mind" stops the booking instead of being booked.
      if (STOP.test(normalize(text))) { endFlow(); say("No problem. Ask me anything else."); return; }
      // A question gets its answer, then the same booking step again.
      var side = sideQuestion(cfg, text, null, flow.step === "name");
      if (side) {
        // Changing a booking they already have is not part of making a new one.
        if (side.intent === "change") endFlow();
        say(side.text);
        actions(side.actions.filter(function (a) { return !a.flow; }));
        if (!flow) return;
        if (flow.step === "service") return askService();
        if (flow.step === "day") return askDay();
        if (flow.step === "name") return askName();
        return askTime(flow.dayIndex, flow.today);
      }
      if (flow.step === "name") { flow.name = text.replace(/\s+/g, " ").slice(0, 40); return finishBooking(); }
      if (flow.step === "service") { flow.service = text; return askDay(); }
      if (flow.step === "day") return typedDay(text);
      if (flow.step === "time") return typedTime(text);
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var text = input.value.trim();
      if (!text) return;
      input.value = "";
      hear(text);
      if (flow) flowInput(text); else respond(text);
    });

    // ----- quick questions

    var quick = [
      { label: "Are you open?", q: "are you open" },
      { label: "Prices", q: "prices" },
      { label: "Book a time", book: true },
      { label: "Walk-ins?", q: "do you take walk ins" },
      { label: "Where are you?", q: "where are you" }
    ];
    if (cfg.staff && cfg.staff.length) {
      quick.push({ label: cfg.kind === "barber" ? "Barbers" : cfg.kind === "braid" ? "Braiders" : "Stylists", q: "who works there" });
    }
    quick.forEach(function (c) {
      var b = el("button", "chip", c.label);
      b.type = "button";
      b.addEventListener("click", function () {
        hear(c.label);
        if (c.book) return startBooking();
        endFlow();
        respond(c.q);
      });
      chips.appendChild(b);
    });

    // ----- open and close

    function open() {
      panel.hidden = false;
      launch.hidden = true;
      launch.setAttribute("aria-expanded", "true");
      if (!greeted) {
        greeted = true;
        say("Hey, you've reached the front desk at " + cfg.name + ". " + (st.text ? st.text + " " : "") + "What do you need?");
        if (cfg.note || cfg.sample) say(cfg.note || "Sample. On your real site this answers with your own prices and sends booking requests to your phone.", "note");
      }
      panel.focus();
      scroll();
    }

    function shut() {
      panel.hidden = true;
      launch.hidden = false;
      launch.setAttribute("aria-expanded", "false");
      launch.focus();
    }

    launch.addEventListener("click", open);
    close.addEventListener("click", shut);
    panel.addEventListener("keydown", function (ev) { if (ev.key === "Escape") shut(); });

    // Sit above a fixed bottom bar (like a "Call now" bar) instead of on it.
    function lift() {
      var bar = doc.querySelector(opts.clear || ".callbar"), h = 0;
      if (bar) {
        var cs = root.getComputedStyle(bar), r = bar.getBoundingClientRect();
        if (cs.display !== "none" && cs.position === "fixed" && r.height) h = Math.max(0, Math.round(root.innerHeight - r.top));
      }
      host.style.setProperty("--fd-lift", h + "px");
    }
    lift();
    root.addEventListener("resize", lift);

    if (opts.open) open();
    return { host: host, open: open, close: shut };
  }

  var api = {
    mount: mount,
    fromSample: fromSample,
    reply: reply,
    status: status,
    clock: clock,
    dayOptions: dayOptions,
    timeOptions: timeOptions,
    sideQuestion: sideQuestion,
    findServices: findServices,
    namesService: namesService,
    bookingText: bookingText,
    questionText: questionText,
    ownerTexts: ownerTexts,
    channel: channel,
    smsLink: smsLink,
    telLink: telLink,
    mapsLink: mapsLink,
    reviewLink: reviewLink,
    normalize: normalize
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FrontDesk = api;
  if (root.document && root.FRONT_DESK) mount(root.FRONT_DESK);
})(typeof window !== "undefined" ? window : globalThis);
