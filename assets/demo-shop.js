// A made-up shop for showing Front Desk. Not a real business. The phone number
// is from the 555-01xx range kept for examples, so nothing here reaches anyone.
window.FD_DEMO = {
  name: "Corner Chair Barbershop",
  kind: "barber",
  phone: "(773) 555-0142",
  text: "(773) 555-0142",
  address: "100 Example Ave, Chicago, IL",
  area: "Chatham",
  timezone: "America/Chicago",
  // Monday first, minutes from midnight. Closed Sunday and Monday.
  hours: [null, [540, 1140], [540, 1140], [540, 1140], [540, 1200], [480, 1080], null],
  services: [
    { name: "Haircut", price: "$30", note: "Fades, tapers and classic cuts, finished clean." },
    { name: "Lining", price: "$15", note: "A crisp edge up between cuts." },
    { name: "Haircut & beard", price: "$40", note: "Full cut plus beard shape and line." },
    { name: "Beard trim", price: "$15", note: "Shape, line and tidy." },
    { name: "Kids' cut", price: "$20", note: "Twelve and under." }
  ],
  staff: ["Mel", "Tati", "Rocko"],
  walkIns: "both",
  payments: ["cash", "Cash App", "Zelle", "cards"],
  parking: "Free street parking out front.",
  kids: true,
  extra: [
    { q: ["wifi", "wi fi"], a: "Yes, free wifi. Ask your barber for the password." },
    { q: ["senior", "seniors", "military", "discount"], a: "Seniors and military get $5 off any cut." }
  ],
  sample: true,
  note: "This is a demo shop. Ask it what a customer would ask.",
  plug: "+17086829676",
  plugText: "I want Front Desk for my shop."
};
