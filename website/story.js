const $ = (s) => document.querySelector(s),
  pages = [...document.querySelectorAll("section")];
let current = 0;
function show() {
  current = Math.max(
    0,
    pages.findIndex((p) => "#" + p.id === location.hash),
  );
  pages.forEach((p, i) => (p.hidden = i !== current));
  document
    .querySelectorAll('a[href^="#"]')
    .forEach((a) =>
      a.setAttribute(
        "aria-current",
        a.hash === "#" + pages[current].id ? "page" : "false",
      ),
    );
  $("#count").textContent = current + 1 + " / " + pages.length;
  $("#prev").disabled = current === 0;
  $("#next").disabled = current === pages.length - 1;
  window.scrollTo(0, 0);
}
pages.forEach((p) => {
  const a = document.createElement("a");
  a.href = "#" + p.id;
  a.ariaLabel = p.querySelector("h1,h2").textContent;
  $("#dots").append(a);
});
const move = (d) => {
  if (pages[current + d]) location.hash = pages[current + d].id;
};
$("#prev").onclick = () => move(-1);
$("#next").onclick = () => move(1);
$("#full").hidden = !document.fullscreenEnabled;
$("#full").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    $("#full").hidden = true;
  }
};
addEventListener("hashchange", show);
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (["ArrowRight", "PageDown", "ArrowLeft", "PageUp"].includes(e.key)) {
    e.preventDefault();
    move(["ArrowRight", "PageDown"].includes(e.key) ? 1 : -1);
  }
  if (e.key === "f") $("#full").click();
});
function select(parent, output, data) {
  const buttons = data.map(([title, body, x, y, color]) => {
    const b = document.createElement("button");
    b.textContent = title;
    if (x) {
      b.style.cssText =
        "left:" + x / 5 + "%;top:" + y / 4.5 + "%;--dot:" + color;
    }
    b.onclick = () => {
      buttons.forEach((a) => a.setAttribute("aria-pressed", a === b));
      $(output).innerHTML = body;
    };
    $(parent).append(b);
    return b;
  });
  buttons[0].click();
}
const memories = [
  [
    "Job search",
    "<b>March 11 · After work</b>“I stayed late, grabbed some fries and opened the job application. I was so tired I closed it again. The deadline was midnight.”",
    343,
    253,
    "#b5b6ff",
  ],
  [
    "Overtime",
    "<b>February 5 · A longer day</b>“I said yes to another project. That’s three late shifts this week.”",
    119,
    103,
    "#97dcbd",
  ],
  [
    "Cravings",
    "<b>February 12 · On the way home</b>“Every time I leave work after nine, I start craving something salty.”",
    244,
    55,
    "#97dcbd",
  ],
  [
    "Junk food",
    "<b>March 18 · Another late shift</b>“Picked up a burger and fries again. I meant to finish the application when I got home.”",
    373,
    99,
    "#97dcbd",
  ],
  [
    "Late shifts",
    "<b>March 11 and 18 · Repeated events</b>“Worked until ten. Missed the deadline.” A week later, “Another late shift. Didn’t send the form.”",
    199,
    207,
    "#ffb096",
  ],
  [
    "Sleep",
    "<b>March 12 · The next morning</b>“Scrolled until one. Slept through the alarm and missed my study time.”",
    68,
    260,
    "#ffb096",
  ],
  [
    "Self-talk",
    "<b>August 8 · An exception</b>“I had all Saturday free. I closed the application because I was scared of another rejection.”",
    270,
    380,
    "#ffe08b",
  ],
  [
    "Rejection",
    "<b>July 16 · A setback</b>“Got turned down today. I’m starting to wonder if I’m good enough.”",
    424,
    365,
    "#ffe08b",
  ],
  [
    "Practice",
    "<b>April 9 · What helped</b>“Read two pages of interview notes at lunch. First time I studied this week.”",
    113,
    391,
    "#b5b6ff",
  ],
];
const network = $(".graph svg");
function draw(tag, attributes) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, val] of Object.entries(attributes))
    el.setAttribute(key, val);
  network.append(el);
  return el;
}
const edges = [
  [1, 2],
  [2, 3],
  [1, 4],
  [3, 4],
  [4, 5],
  [5, 8],
  [4, 0],
  [8, 0],
  [6, 0],
  [0, 7],
  [6, 7],
  [6, 8],
  [3, 0],
];
const links = edges.map(([i, j]) =>
  draw("line", {
    x1: memories[i][2],
    y1: memories[i][3],
    x2: memories[j][2],
    y2: memories[j][3],
  }),
);
memories.forEach(([, , x, y, color], i) => {
  for (let j = 0; j < 12; j++) {
    const a = i * 2 + j * 2.4,
      r = 60 + ((j * 17 + i * 3) % 44);
    const px = x + Math.cos(a) * r,
      py = y + Math.sin(a) * r;
    if (
      px < 9 ||
      px > 491 ||
      py < 9 ||
      py > 441 ||
      memories.some((m) => Math.hypot(m[2] - px, m[3] - py) < 55)
    )
      continue;
    draw("line", { x1: x, y1: y, x2: px, y2: py, opacity: 0.42 });
    draw("circle", {
      cx: px,
      cy: py,
      r: 3 + (j % 5),
      fill: color,
      "stroke-width": 1,
    });
  }
});
select(".graph", "#source", memories);
function focusLinks(i) {
  links.forEach((l, k) => l.classList.toggle("linked", edges[k].includes(i)));
}
document
  .querySelectorAll(".graph button")
  .forEach((b, i) => b.addEventListener("click", () => focusLinks(i)));
focusLinks(0);
select("#steps", "#trace", [
  [
    "The agent loop",
    "<b>Model → tool → result → model</b>The phone saves your message first. AgentRunner sends allowed context to OpenRouter with tool_choice set to auto. It validates tool calls, executes them locally and returns results until the model replies.",
  ],
  [
    "The minimal harness",
    "<b>Who decides what?</b>The model can ask a question, search, inspect approved media or answer directly. The runtime validates tool arguments, filters private records and enforces cancellation and spending limits measured in tokens.",
  ],
  [
    "Relate graph retrieval",
    "<b>searchMemory + traverseGraph</b>Search by date or topic, then follow up to 3 hops and 60 permitted records per traversal. A missed deadline and a free Saturday can reveal different obstacles.",
  ],
  [
    "Evidence & corrections",
    "<b>proposeMemoryPatch</b>BeMe checks quotes against original user messages. Corrections supersede earlier claims while preserving the source. Phone-only entries and their derivatives stay out of model requests.",
  ],
  [
    "Context & token limits",
    "<b>updateWorkingSummary</b>Above 60% estimated context use, BeMe warns the model. It can replace tool history with a summary while keeping the current message and instructions. Originals remain retrievable. Each run allows up to 40 model calls.",
  ],
  [
    "Pattern review",
    "<b>organizeLife</b>“Late shifts came up twice. On Saturday, you mentioned rejection. Does that still feel true?” BeMe can propose a pattern with supporting entries and exceptions for you to review.",
  ],
]);
select("#choices", "#preview", [
  [
    "Voice, text & attachments",
    '<b>Hey, Sam!</b><img src="assets/hello.svg" alt=""><strong>How was your day?</strong><em>Type or tap the mic</em><small>Review the transcript before sending. Add a photo, video or file when it helps. Model support varies.</small>',
  ],
  [
    "Mood & energy",
    '<b>My week</b><svg viewBox="0 0 260 120"><path d="M8 96L52 48 100 72 148 26 196 49 250 18" fill="none" stroke="#555ccd" stroke-width="6"/><path d="M8 48L52 72 100 96 148 72 196 24 250 48" fill="none" stroke="#dc5d49" stroke-width="6"/></svg><strong>Mood and energy</strong><em>Friday · Good, a little tired</em><small>Rate each from 1 to 5. BeMe keeps your own words alongside the ratings you choose.</small>',
  ],
  [
    "Goals & habits",
    "<b>Read more</b><em>Goal · Read one book</em><em>Habit · Open it at lunch</em><strong>Two pages today!</strong><small>Use /goal in chat to connect a new update. Log what you tried, what worked and what got in the way.</small>",
  ],
  [
    "Weekly & monthly reviews",
    "<b>Looking back</b><em>This week</em><strong>“You found time at lunch on Friday.”</strong><small>Compare then and now, explore possible patterns and open the entries behind each review.</small>",
  ],
  [
    "Rewards & gentle nudges",
    "<b>Small wins</b><em>+10 points for trying</em><strong>My reward<br>A bookstore visit</strong><small>Set your own rewards. Turn on phone reminders, choose quiet hours or snooze them for a while.</small>",
  ],
]);
show();
