let secondsLeft = 25 * 60;
const timeText = document.getElementById("time");

function tick() {
  secondsLeft -= 1;
  timeText.textContent = secondsLeft;
}

document.getElementById("start").addEventListener("click", () => {
  setInterval(tick, 1000); // runs tick every second
});