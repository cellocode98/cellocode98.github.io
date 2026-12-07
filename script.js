const root = document.documentElement;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- Light and dark theme ---------- */

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const themeButton = document.querySelector(".theme-toggle");

function activeTheme() {
  return root.dataset.theme || (darkQuery.matches ? "dark" : "light");
}

function showTheme() {
  const theme = activeTheme();
  root.dataset.activeTheme = theme;
  themeButton.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
}

themeButton.addEventListener("click", () => {
  const next = activeTheme() === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try {
    localStorage.setItem("theme", next);
  } catch (e) {
    // Private browsing can block storage; the theme still changes for this visit.
  }
  showTheme();
});

darkQuery.addEventListener("change", showTheme);
showTheme();

/* ---------- Skills highlight the projects that use them ---------- */

const stops = [...document.querySelectorAll(".stop")];
const route = document.querySelector(".route");
const filterText = document.querySelector(".filter-text");
const filterClear = document.querySelector(".filter-clear");
const skillButtons = [...document.querySelectorAll("button.skill")];
const projects = document.querySelector("#projects");

function techOf(stop) {
  return [...stop.querySelectorAll(".tech li")].map((li) => li.textContent.trim());
}

function projectsUsing(skill) {
  return stops.filter((stop) => techOf(stop).includes(skill));
}

// Show how many projects use each skill, right on its button.
for (const button of skillButtons) {
  const count = projectsUsing(button.dataset.skill).length;
  const badge = document.createElement("span");
  badge.className = "count";
  badge.innerHTML = `<span class="sr-only">, used in </span>${count}<span class="sr-only"> project${count === 1 ? "" : "s"}</span>`;
  button.append(badge);
}

function clearFilter() {
  route.classList.remove("is-filtering");
  stops.forEach((stop) => stop.classList.remove("is-match"));
  document.querySelectorAll(".tech li.is-hit").forEach((li) => li.classList.remove("is-hit"));
  skillButtons.forEach((b) => b.setAttribute("aria-pressed", "false"));
  filterText.textContent = "";
  filterClear.hidden = true;
}

function applyFilter(skill) {
  clearFilter();
  const matches = projectsUsing(skill);
  route.classList.add("is-filtering");
  for (const stop of matches) {
    stop.classList.add("is-match");
    stop.querySelectorAll(".tech li").forEach((li) => {
      if (li.textContent.trim() === skill) li.classList.add("is-hit");
    });
  }
  skillButtons.find((b) => b.dataset.skill === skill)?.setAttribute("aria-pressed", "true");
  const noun = matches.length === 1 ? "project that uses" : "projects that use";
  filterText.innerHTML = `Highlighting the <strong>${matches.length}</strong> ${noun} <strong></strong>.`;
  filterText.querySelector("strong:last-child").textContent = skill;
  filterClear.hidden = false;
}

for (const button of skillButtons) {
  button.addEventListener("click", () => {
    if (button.getAttribute("aria-pressed") === "true") {
      clearFilter();
      return;
    }
    applyFilter(button.dataset.skill);
    projects.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth" });
  });
}

filterClear.addEventListener("click", clearFilter);

/* ---------- The route fills in as you scroll down the projects ---------- */

let ticking = false;

function updateRoute() {
  ticking = false;
  const box = route.getBoundingClientRect();
  // The "car" sits 60% of the way down the window.
  const carY = window.innerHeight * 0.6;
  const progress = Math.min(1, Math.max(0, (carY - box.top) / box.height));
  route.style.setProperty("--progress", progress.toFixed(4));

  for (const stop of stops) {
    const marker = stop.querySelector(".marker").getBoundingClientRect();
    stop.classList.toggle("is-passed", marker.top + marker.height / 2 <= carY);
  }
}

function requestUpdate() {
  if (!ticking) {
    ticking = true;
    requestAnimationFrame(updateRoute);
  }
}

window.addEventListener("scroll", requestUpdate, { passive: true });
window.addEventListener("resize", requestUpdate);
updateRoute();

/* ---------- Copy email ---------- */

// Older browsers and some embedded views block the Clipboard API, so fall back to a hidden text box.
function copyWithTextBox(text) {
  const box = document.createElement("textarea");
  box.value = text;
  box.setAttribute("readonly", "");
  box.style.position = "fixed";
  box.style.opacity = "0";
  document.body.append(box);
  box.select();
  const copied = document.execCommand("copy");
  box.remove();
  return copied;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    return copyWithTextBox(text);
  }
}

for (const button of document.querySelectorAll(".copy-button")) {
  let timer;
  button.addEventListener("click", async () => {
    if (await copyText(button.dataset.copy)) {
      button.textContent = "Copied";
      button.classList.add("is-copied");
    } else {
      button.textContent = "Couldn't copy. Select the address instead.";
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.textContent = "Copy";
      button.classList.remove("is-copied");
    }, 2000);
  });
}
