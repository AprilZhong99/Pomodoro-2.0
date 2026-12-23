// ---------- Settings you can change ----------

// Lengths are in minutes. Tip: set one to 0.1 (6 seconds) to test the timer quickly.
const LENGTHS = {
  short: { work: 25, break: 5 },
  long: { work: 50, break: 10 },
};

// "ink" is the text colour that is easy to read on top of each background.
const COLOURS = [
  { name: "Tomato", background: "#b84a35", ink: "#ffffff" },
  { name: "Peach", background: "#f4b8a0", ink: "#3a2a24" },
  { name: "Butter", background: "#f3d27a", ink: "#3a2a24" },
  { name: "Sage", background: "#a3bf9c", ink: "#26332a" },
  { name: "Forest", background: "#35604a", ink: "#ffffff" },
  { name: "Sky", background: "#a9cfe4", ink: "#21323d" },
  { name: "Denim", background: "#36527a", ink: "#ffffff" },
  { name: "Lavender", background: "#c3b2e0", ink: "#30264a" },
  { name: "Plum", background: "#6d3d60", ink: "#ffffff" },
  { name: "Cocoa", background: "#65463a", ink: "#ffffff" },
];

// ---------- State: everything the app needs to remember ----------

let queue = [];         // like a Python list of dicts: { task: "Essay", length: "short" }
let phase = "work";     // "work" or "break"
let secondsLeft = 0;    // for queue[0], the current session
let running = false;
let endTime = 0;        // the clock time (in milliseconds) when this phase ends
let colourName = "Tomato";

// ---------- Elements on the page ----------

const timeText = document.getElementById("time");
const phaseText = document.getElementById("phase");
const taskText = document.getElementById("current-task");
const ring = document.getElementById("ring");
const startButton = document.getElementById("start");
const resetButton = document.getElementById("reset");
const addForm = document.getElementById("add-form");
const taskInput = document.getElementById("task");
const queueList = document.getElementById("queue");
const emptyMessage = document.getElementById("empty-message");
const colourButtons = document.getElementById("colours");

// ---------- Timer ----------

// How long the current phase lasts in total, in seconds.
function phaseLength() {
  const length = queue.length > 0 ? queue[0].length : addForm.elements.plan.value;
  return LENGTHS[length][phase] * 60;
}

function start() {
  if (queue.length === 0) {
    taskInput.focus(); // there is nothing to time yet, so point to the form
    return;
  }
  unlockSound();
  endTime = Date.now() + secondsLeft * 1000;
  running = true;
  update();
}

function stop() {
  tick(); // bring secondsLeft up to date first
  running = false;
  update();
}

// Go back to the full time of the current work or break.
function reset() {
  running = false;
  secondsLeft = phaseLength();
  update();
}

// Runs four times a second. It compares against the real clock instead of
// subtracting 1 each time, so the timer stays accurate if the browser is slow.
function tick() {
  if (!running) return;
  const newSeconds = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
  if (newSeconds === secondsLeft) return;
  secondsLeft = newSeconds;
  if (secondsLeft === 0) {
    finishPhase();
  } else {
    showTime();
    save();
  }
}

function finishPhase() {
  playAlarm();
  if (phase === "work") {
    // Work is over: the break starts by itself.
    phase = "break";
    secondsLeft = phaseLength();
    endTime = Date.now() + secondsLeft * 1000;
    update();
  } else {
    // The break is over: load the next session and wait for Start.
    removeSession(0);
  }
}

// ---------- Queue ----------

function addSession(task, length) {
  queue.push({ task: task, length: length });
  if (queue.length === 1) loadFirstSession();
  update();
}

function removeSession(index) {
  queue.splice(index, 1); // like queue.pop(index) in Python
  if (index === 0) loadFirstSession();
  update();
}

function loadFirstSession() {
  phase = "work";
  running = false;
  secondsLeft = phaseLength();
}

// ---------- Sound (made with code, so there is no audio file to load) ----------

let audio = null;

// Browsers only allow sound after a click, so the buttons call this first.
function unlockSound() {
  if (audio === null) audio = new AudioContext();
  audio.resume();
}

// One soft bell: two notes that fade out. "delay" is in seconds.
function playChime(delay) {
  const startAt = audio.currentTime + delay;
  for (const frequency of [660, 990]) {
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, startAt);
    volume.gain.exponentialRampToValueAtTime(0.3, startAt + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, startAt + 1.1);
    note.connect(volume).connect(audio.destination);
    note.start(startAt);
    note.stop(startAt + 1.2);
  }
}

// The alarm sounds twice in a row.
function playAlarm() {
  unlockSound();
  playChime(0);
  playChime(1.3);
}

// ---------- Drawing the page ----------

// 1499 becomes "24:59"
function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  return String(minutes).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
}

function showTime() {
  const phaseName = phase === "work" ? "Work" : "Break";
  timeText.textContent = formatTime(secondsLeft);
  phaseText.textContent = phaseName;
  ring.style.setProperty("--progress", (1 - secondsLeft / phaseLength()) * 100 + "%");
  document.title = queue.length > 0
    ? formatTime(secondsLeft) + " " + phaseName + " | Pomodoro 2.0"
    : "Pomodoro 2.0";
}

function showQueue() {
  queueList.replaceChildren(); // empty the list, then build it again
  queue.forEach((session, index) => {
    const item = document.createElement("li");
    const text = document.createElement("div");
    const name = document.createElement("p");
    const details = document.createElement("p");
    const removeButton = document.createElement("button");
    const minutes = LENGTHS[session.length];

    name.className = "task-name";
    name.textContent = session.task;
    details.className = "details";
    details.textContent = (index === 0 ? "Now: " : "") + minutes.work + " min work, " + minutes.break + " min break";
    removeButton.type = "button";
    removeButton.textContent = "×";
    removeButton.setAttribute("aria-label", "Remove " + session.task);
    removeButton.addEventListener("click", () => removeSession(index));

    text.append(name, details);
    item.append(text, removeButton);
    queueList.append(item);
  });
  emptyMessage.hidden = queue.length > 0;
}

function showColour() {
  const colour = COLOURS.find((c) => c.name === colourName) || COLOURS[0];
  document.documentElement.style.setProperty("--theme", colour.background);
  document.documentElement.style.setProperty("--ink", colour.ink);
  for (const button of colourButtons.children) {
    button.setAttribute("aria-pressed", button.title === colour.name);
  }
}

// Call this after anything changes: it redraws the page and saves.
function update() {
  showTime();
  showQueue();
  taskText.textContent = queue.length > 0 ? queue[0].task : "Add a session to begin";
  startButton.textContent = running ? "Stop" : "Start";
  save();
}

// ---------- Remembering things after the page closes ----------

function save() {
  localStorage.setItem("pomodoro", JSON.stringify({ queue, phase, secondsLeft, colourName }));
}

// A timer that was running when the page closed comes back paused.
function load() {
  const saved = JSON.parse(localStorage.getItem("pomodoro"));
  if (saved === null) {
    secondsLeft = phaseLength();
    return;
  }
  queue = saved.queue;
  phase = saved.phase;
  colourName = saved.colourName;
  secondsLeft = queue.length > 0 ? saved.secondsLeft : phaseLength();
}

// ---------- Connecting the buttons ----------

startButton.addEventListener("click", () => {
  if (running) {
    stop();
  } else {
    start();
  }
});

resetButton.addEventListener("click", reset);

document.getElementById("test-sound").addEventListener("click", playAlarm);

addForm.addEventListener("submit", (event) => {
  event.preventDefault(); // stop the browser from reloading the page
  const task = taskInput.value.trim();
  taskInput.value = "";
  if (task === "") return; // only spaces were typed
  addSession(task, addForm.elements.plan.value);
  taskInput.focus();
});

// With an empty queue, the clock previews the length you picked.
addForm.addEventListener("change", () => {
  if (queue.length === 0) reset();
});

for (const colour of COLOURS) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "swatch";
  button.title = colour.name;
  button.setAttribute("aria-label", colour.name);
  button.style.background = colour.background;
  button.addEventListener("click", () => {
    colourName = colour.name;
    showColour();
    save();
  });
  colourButtons.append(button);
}

// ---------- Start the app ----------

load();
showColour();
update();

// Browsers slow down setInterval in tabs you aren't looking at, which could make
// the alarm up to a minute late. A "worker" runs separately and isn't slowed down,
// so it sends a message four times a second and each message runs tick().
const workerCode = "setInterval(() => postMessage(0), 250);";
const worker = new Worker(URL.createObjectURL(new Blob([workerCode])));
worker.onmessage = tick;
