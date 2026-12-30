import { authDestination } from "@/lib/auth-destination";

type Navigation = { push: (href: string) => void; refresh: () => void };

/** Navigate immediately. Only the decoration outlives the login route. */
export function enterAccount(router: Navigation, callbackUrl: string) {
  const destination = authDestination(callbackUrl);
  const path = destination.split(/[?#]/, 1)[0];
  // A plain site-home callback is a normal sign-in. Preserve specific return
  // links (booking details, room scans and other workflows) without a portal wait.
  const href = path === "/" ? "/auth/continue" : destination;
  if (["/", "/auth/continue", "/account", "/manager_dashboard"].includes(path)) {
    beginWalk();
  }
  router.push(href);
  router.refresh();
}

function beginWalk() {
  const source = document.querySelector<HTMLElement>(".haven-vault .key-scene");
  if (!source || !window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches) return;
  if (document.querySelector(".key-walk")) return;

  // Never retain an auth form or its inputs across routes. The decorative
  // scene is a sibling of the form and contains only the printed key and door.
  const walk = document.createElement("div");
  walk.className = "key-walk";
  walk.setAttribute("aria-hidden", "true");
  const scene = source.cloneNode(true) as HTMLElement;
  walk.append(scene);
  walk.style.setProperty("--scene-height", source.offsetHeight + "px");

  let tapped = false;
  const observer = new MutationObserver(reveal);
  // The intermediate redirect and the Suspense loader are not destinations.
  // All six staff roles use app-shell. My Stay uses customer-shell.
  function reveal() {
    if (!tapped) return;
    const shells = document.querySelectorAll(".customer-shell, .app-shell");
    if (!Array.from(shells).some(shell => shell.getClientRects().length)) return;
    observer.disconnect();
    window.clearTimeout(timeout);
    timeout = window.setTimeout(finish, 2000);
    walk.setAttribute("data-enter", "");
  }

  function finish() {
    observer.disconnect();
    window.clearTimeout(timeout);
    window.removeEventListener("pagehide", finish);
    window.removeEventListener("popstate", finish);
    window.removeEventListener("keydown", finish);
    walk.remove();
  }

  // Fail open on an interrupted route, missing animation, or server error.
  let timeout = window.setTimeout(finish, 6500);
  window.addEventListener("pagehide", finish);
  window.addEventListener("popstate", finish);
  window.addEventListener("keydown", finish);
  walk.addEventListener("click", finish);
  walk.addEventListener("animationend", event => {
    if (event.animationName === "key-tap") {
      tapped = true;
      reveal();
    }
    if (event.animationName === "key-cross") finish();
  });
  document.body.append(walk);
  observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ["hidden", "style"] });
}
