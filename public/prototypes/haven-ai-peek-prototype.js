const states = {
  current: {
    status: "Guidance ready",
    heading: "RECOMMENDED NEXT STEP",
    drawerHeading: "Recommended next step",
    copy: "Review room readiness and deposit before confirming this arrival.",
    facts: "2 HAVEN facts available",
    time: "Updated 10:42 AM",
    action: "Open recommendation",
    icon: "i-check",
  },
  stale: {
    status: "Needs review",
    heading: "SOURCE FACTS CHANGED",
    drawerHeading: "Review current facts",
    copy: "Recheck the booking record before using the older guidance.",
    facts: "2 HAVEN facts available",
    time: "Older result",
    action: "Review HAVEN facts",
    icon: "i-alert",
  },
  absent: {
    status: "No stored result",
    heading: "BOOKINGS FOCUS",
    drawerHeading: "No recommendation yet",
    copy: "No recommendation is stored. Check the booking and room records directly.",
    facts: "2 HAVEN facts available",
    time: "No analysis yet",
    action: "Review available facts",
    icon: "i-layers",
  },
  unavailable: {
    status: "Unavailable",
    heading: "CONTINUE IN BOOKINGS",
    drawerHeading: "Guidance unavailable",
    copy: "AI guidance is unavailable. Continue with the current booking record.",
    facts: "Facts unavailable",
    time: "Check module records",
    action: "Open HAVEN AI",
    icon: "i-alert",
  },
};

const peek = document.querySelector("#ai-peek");
const dock = document.querySelector("#ai-dock");
const drawer = document.querySelector("#ai-drawer");
const toggle = document.querySelector("#ai-toggle");
const stateSelect = document.querySelector("#preview-state");
let dismissed = false;
let returnFocus = toggle;

function renderState() {
  const state = stateSelect.value;
  const view = states[state];
  peek.dataset.state = state;
  document.querySelector("#peek-status span").textContent = view.status;
  document.querySelector("#peek-status use").setAttribute("href", `#${view.icon}`);
  document.querySelector("#peek-heading").textContent = view.heading;
  document.querySelector("#peek-copy").textContent = view.copy;
  document.querySelector("#peek-facts").textContent = view.facts;
  document.querySelector("#peek-time").textContent = view.time;
  document.querySelector("#open-recommendation-label").textContent = view.action;
  document.querySelector("#drawer-status").textContent = view.status;
  document.querySelector("#drawer-status").dataset.state = state;
  document.querySelector("#drawer-recommendation-heading").textContent = view.drawerHeading;
  document.querySelector("#drawer-copy").textContent = view.copy;
  document.querySelector("#drawer-recommendation .drawer-facts").hidden = state === "unavailable";
  peek.hidden = dismissed || !drawer.hidden;
}

function showDrawer(origin) {
  returnFocus = origin;
  drawer.hidden = false;
  dock.dataset.drawerOpen = "true";
  toggle.setAttribute("aria-expanded", "true");
  toggle.setAttribute("aria-label", "Close HAVEN AI");
  peek.hidden = true;
  document.querySelector("#preview-controls").hidden = true;
  document.querySelector("#close-drawer").focus();
}

function closeDrawer() {
  drawer.hidden = true;
  dock.dataset.drawerOpen = "false";
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "Open HAVEN AI");
  document.querySelector("#preview-controls").hidden = false;
  renderState();
  returnFocus.focus();
}

document.querySelector("#dismiss-peek").addEventListener("click", () => {
  dismissed = true;
  renderState();
  toggle.focus();
});
document.querySelector("#restore-peek").addEventListener("click", () => {
  dismissed = false;
  if (!drawer.hidden) closeDrawer();
  renderState();
  document.querySelector("#open-recommendation").focus();
});
document.querySelector("#open-recommendation").addEventListener("click", (event) => showDrawer(event.currentTarget));
toggle.addEventListener("click", () => drawer.hidden ? showDrawer(toggle) : closeDrawer());
document.querySelector("#close-drawer").addEventListener("click", closeDrawer);
stateSelect.addEventListener("change", () => { dismissed = false; renderState(); });
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !drawer.hidden) closeDrawer();
});

const drawerTabs = [...document.querySelectorAll(".drawer-tabs button")];
function selectDrawerTab(tab, focus = false) {
  for (const button of drawerTabs) {
    const active = button === tab;
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
    document.querySelector(`#drawer-${button.dataset.tab}`).hidden = !active;
  }
  if (focus) tab.focus();
}
drawerTabs.forEach((button, index) => {
  button.addEventListener("click", () => selectDrawerTab(button));
  button.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    selectDrawerTab(drawerTabs[(index + step + drawerTabs.length) % drawerTabs.length], true);
  });
});
selectDrawerTab(drawerTabs[0]);

const bookingTabs = [document.querySelector("#queue-tab"), document.querySelector("#calendar-tab")];
function selectBookingTab(activeTab) {
  for (const button of bookingTabs) {
    const active = button === activeTab;
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
    document.querySelector(`#${button.id.replace("-tab", "-panel")}`).hidden = !active;
  }
}
bookingTabs.forEach((button, index) => {
  button.addEventListener("click", () => selectBookingTab(button));
  button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = bookingTabs[1 - index];
    selectBookingTab(next);
    next.focus();
  });
});
selectBookingTab(bookingTabs[0]);

function filterBookings() {
  const query = document.querySelector("#booking-search").value.trim().toLowerCase();
  const status = document.querySelector("#status-filter").value;
  let visible = 0;
  document.querySelectorAll("tbody tr").forEach((row) => {
    const match = (status === "all" || row.dataset.status === status) && row.textContent.toLowerCase().includes(query);
    row.hidden = !match;
    if (match) visible += 1;
  });
  document.querySelector("#empty-results").hidden = visible > 0;
}
document.querySelector("#booking-search").addEventListener("input", filterBookings);
document.querySelector("#status-filter").addEventListener("change", filterBookings);

document.querySelector("#theme-button").addEventListener("click", (event) => {
  const dark = document.documentElement.dataset.theme !== "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  event.currentTarget.setAttribute("aria-pressed", String(dark));
  event.currentTarget.textContent = dark ? "Light preview" : "Dark preview";
});
document.querySelector("#sample-answer-button").addEventListener("click", () => {
  document.querySelector("#sample-answer").hidden = false;
});

renderState();
