// ---------- Settings you can change ----------

// Lengths are in minutes. Tip: set one to 0.1 (6 seconds) to test the timer quickly.
const LENGTHS = {
  short: { work: 25, break: 5 },
  long: { work: 50, break: 10 },
};

// The sound that plays when each phase ends.
// "notes" are pitches (a higher number sounds higher), "seconds" is how long each
// ping takes to fade, and "gap" is the time from the start of one ping to the next.
const ALARMS = {
  work: { pings: 1, notes: [330, 660], seconds: 5, gap: 0 },     // one long, low bell
  break: { pings: 2, notes: [784, 1175], seconds: 2, gap: 1.3 }, // two brighter pings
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
let deletedTasks = [];  // what Ctrl+Z can bring back, newest last (a stack)
let timesTexts = [];    // the clock time element of each block in the queue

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
  playAlarm(phase); // phase is still the one that just ended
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
  queueList.scrollTop = queueList.scrollHeight; // show the task that was just added
}

function removeSession(index) {
  queue.splice(index, 1); // like queue.pop(index) in Python
  if (index === 0) loadFirstSession();
  update();
}

// The × button. Unlike removeSession on its own, this remembers the task for Ctrl+Z.
function deleteTask(index) {
  tick(); // bring secondsLeft up to date first
  if (index >= queue.length) return;
  deletedTasks.push({ session: queue[index], index: index, phase: phase, secondsLeft: secondsLeft });
  removeSession(index);
}

function undoDelete() {
  if (deletedTasks.length === 0) return;
  const deleted = deletedTasks.pop();
  // Put it back where it was, but never above a session that has started since.
  const place = Math.max(firstMovable(), Math.min(deleted.index, queue.length));
  queue.splice(place, 0, deleted.session);
  if (place === 0) {
    loadFirstSession();
    if (deleted.index === 0) {
      // It was the current task, so bring back its progress too. It comes back paused.
      phase = deleted.phase;
      secondsLeft = deleted.secondsLeft;
    }
  }
  update();
}

// Once the first session has started, it stays on top until it is finished or removed.
function firstSessionStarted() {
  return running || phase === "break" || secondsLeft < phaseLength();
}

// The highest place in the queue that can still change.
function firstMovable() {
  return firstSessionStarted() ? 1 : 0;
}

function canMove(index) {
  return index >= firstMovable() && index < queue.length;
}

function moveSession(oldIndex, newIndex) {
  if (oldIndex === newIndex || !canMove(oldIndex) || !canMove(newIndex)) return;
  const [session] = queue.splice(oldIndex, 1); // take it out, like queue.pop(oldIndex)
  queue.splice(newIndex, 0, session);          // put it back, like queue.insert(newIndex, session)
  if (oldIndex === 0 || newIndex === 0) loadFirstSession();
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

// One bell: its notes play together and fade out. "delay" is how many seconds to wait first.
function playPing(notes, seconds, delay) {
  const startAt = audio.currentTime + delay;
  for (const frequency of notes) {
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, startAt);
    volume.gain.exponentialRampToValueAtTime(0.3, startAt + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds);
    note.connect(volume).connect(audio.destination);
    note.start(startAt);
    note.stop(startAt + seconds + 0.1);
  }
}

// finishedPhase is "work" or "break".
function playAlarm(finishedPhase) {
  const alarm = ALARMS[finishedPhase];
  unlockSound();
  for (let i = 0; i < alarm.pings; i++) {
    playPing(alarm.notes, alarm.seconds, i * alarm.gap);
  }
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

// Makes one block in the queue follow the mouse (or a finger) until it is let go.
// The other blocks shuffle out of the way, and the queue itself changes at the end.
function startDrag(event, item, oldIndex) {
  const grabbedAt = event.clientY - item.getBoundingClientRect().top;
  item.classList.add("dragging");

  function drag(event) {
    if (event.pointerId !== pointerId) return;
    // The timer can finish mid-drag and rebuild the list, so this block may be gone.
    if (!item.isConnected) return endDrag();

    // Scroll a long queue when the pointer reaches its top or bottom edge.
    const list = queueList.getBoundingClientRect();
    if (event.clientY < list.top + 20) queueList.scrollTop -= 10;
    if (event.clientY > list.bottom - 20) queueList.scrollTop += 10;

    // Where the block should be on the screen, kept inside the list.
    const lowest = list.bottom - item.offsetHeight;
    const top = Math.max(list.top, Math.min(lowest, event.clientY - grabbedAt));

    // Pass a neighbour once the pointer goes past the neighbour's middle.
    // A session that has started stays on top. If there isn't one, this is null.
    const locked = firstMovable() === 1 ? queueList.children[0] : null;
    while (item.previousElementSibling !== locked && event.clientY < middleOf(item.previousElementSibling)) {
      item.after(item.previousElementSibling);
    }
    while (item.nextElementSibling && event.clientY > middleOf(item.nextElementSibling)) {
      item.before(item.nextElementSibling);
    }

    item.style.transform = "none"; // measure its normal place, then shift it from there
    item.style.transform = "translateY(" + (top - item.getBoundingClientRect().top) + "px)";
  }

  function drop(event) {
    if (event.pointerId !== pointerId) return;
    endDrag();
    if (!item.isConnected) return;
    const newIndex = [...queueList.children].indexOf(item);
    moveSession(oldIndex, newIndex);
  }

  function cancel(event) {
    if (event.pointerId !== pointerId) return;
    endDrag();
    showQueue(); // put everything back in the saved order
  }

  function endDrag() {
    item.classList.remove("dragging");
    item.style.transform = "";
    window.removeEventListener("pointermove", drag);
    window.removeEventListener("pointerup", drop);
    window.removeEventListener("pointercancel", cancel);
  }

  const pointerId = event.pointerId; // ignore a second finger
  window.addEventListener("pointermove", drag);
  window.addEventListener("pointerup", drop);
  window.addEventListener("pointercancel", cancel);
}

function middleOf(element) {
  const box = element.getBoundingClientRect();
  return box.top + box.height / 2;
}

// The dots at the left of a block. They also let you move it with the arrow keys.
function makeHandle(index) {
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "handle";
  handle.disabled = !canMove(index);
  if (index === 0) handle.textContent = "⌛"; // marks the current task
  handle.setAttribute("aria-label", "Move " + queue[index].task + ". Drag it, or use the up and down arrow keys.");
  handle.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault(); // stop the page from scrolling
    const newIndex = event.key === "ArrowUp" ? index - 1 : index + 1;
    if (!canMove(newIndex)) return;
    moveSession(index, newIndex);
    // The list was just rebuilt, so put the keyboard focus back on the moved block.
    queueList.children[newIndex].querySelector(".handle").focus();
  });
  return handle;
}

// 3:05 in the afternoon becomes "3:05 PM" (or "15:05", depending on the computer's settings)
function formatClock(milliseconds) {
  return new Date(milliseconds).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// Works out when each session will start and end (break included), as if you start
// now and take no extra pauses. While the timer is stopped, the times keep moving later.
function showClockTimes() {
  let clock = Date.now();
  queue.forEach((session, index) => {
    const minutes = LENGTHS[session.length];
    const startsAt = clock;
    if (index === 0) {
      clock = running ? endTime : clock + secondsLeft * 1000;
      if (phase === "work") clock += minutes.break * 60 * 1000;
    } else {
      clock += (minutes.work + minutes.break) * 60 * 1000;
    }

    const started = index === 0 && firstSessionStarted();
    const text = started
      ? "Until " + formatClock(clock)
      : formatClock(startsAt) + " – " + formatClock(clock);
    if (timesTexts[index].textContent !== text) timesTexts[index].textContent = text;
  });
}

function showQueue() {
  const scrolledTo = queueList.scrollTop;
  queueList.replaceChildren(); // empty the list, then build it again
  timesTexts = [];
  queue.forEach((session, index) => {
    const item = document.createElement("li");
    const handle = makeHandle(index);
    const text = document.createElement("div");
    const name = document.createElement("p");
    const times = document.createElement("p");
    const details = document.createElement("p");
    const removeButton = document.createElement("button");
    const minutes = LENGTHS[session.length];

    text.className = "session";
    name.className = "task-name";
    name.textContent = session.task;
    times.className = "times";
    timesTexts.push(times);
    details.className = "details";
    details.textContent = minutes.work + " min work, " + minutes.break + " min break";
    removeButton.className = "remove";
    removeButton.type = "button";
    removeButton.textContent = "×";
    removeButton.setAttribute("aria-label", "Remove " + session.task);
    removeButton.addEventListener("click", () => deleteTask(index));

    if (index === 0) {
      const label = document.createElement("p");
      label.className = "current-label";
      label.textContent = "Current task";
      text.append(label);
      item.classList.add("current");
    }
    text.append(name, times, details);
    item.append(handle, text, removeButton);
    queueList.append(item);

    if (canMove(index)) {
      item.classList.add("movable");
      item.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || removeButton.contains(event.target)) return;
        // On a touch screen only the dots drag, so a swipe elsewhere still scrolls.
        if (event.pointerType === "touch" && !handle.contains(event.target)) return;
        startDrag(event, item, index);
      });
    }
  });
  emptyMessage.hidden = queue.length > 0;
  queueList.scrollTop = scrolledTo; // rebuilding the list would jump back to the top
  showClockTimes();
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

document.getElementById("test-work").addEventListener("click", () => playAlarm("work"));
document.getElementById("test-break").addEventListener("click", () => playAlarm("break"));

// Ctrl+Z (Cmd+Z on a Mac) brings back the last deleted task.
document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== "z") return;
  // While you are typing a task name, Ctrl+Z should undo your typing as usual.
  if (event.target === taskInput && taskInput.value !== "") return;
  if (deletedTasks.length === 0) return;
  event.preventDefault();
  undoDelete();
});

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
// so it sends a message four times a second and each message runs tick()
// and keeps the clock times in the queue up to date.
const workerCode = "setInterval(() => postMessage(0), 250);";
const worker = new Worker(URL.createObjectURL(new Blob([workerCode])));
worker.onmessage = () => {
  tick();
  showClockTimes();
};
