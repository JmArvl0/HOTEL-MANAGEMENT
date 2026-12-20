import "./fonts.css";
import "./start.css";

const DEFAULT_VIEW = "start";
const screens = ["booking", "rules", "manager", "forecasts"];
const frame = document.querySelector("iframe")!, intro = document.querySelector("main")!;

/** The chosen screen follows the address, and opens in a frame so its styles stay separate. */
function show() {
  const name = location.hash.slice(1) || DEFAULT_VIEW;
  const screen = screens.includes(name);
  frame.hidden = !screen;
  intro.hidden = screen;
  if (screen) frame.src = `./${name}.html`;
  for (const link of document.querySelectorAll(".preview-strip a")) {
    if (link.getAttribute("href") === `#${screen ? name : "start"}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}
addEventListener("hashchange", show);
show();
