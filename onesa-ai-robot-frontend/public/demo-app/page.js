/** Demo page behaviour: the fixed line at the top and the "needs an account" note. */
const bar = document.querySelector(".demo-bar");
const dialog = document.getElementById("demo-account");
const toolbar = document.querySelector(".toolbar");

// The workspace bar sticks below the demo line, and jump targets clear both, whatever
// height a narrow screen or large text gives them.
const heights = new ResizeObserver(() => {
  const { style } = document.body;
  style.setProperty("--demo-bar", `${bar.offsetHeight}px`);
  style.setProperty("--demo-toolbar", `${toolbar.offsetHeight}px`);
});
heights.observe(bar);
heights.observe(toolbar);

for (const link of document.querySelectorAll("[data-demo-account]"))
  link.addEventListener("click", (event) => {
    event.preventDefault();
    document.getElementById("demo-account-reason").textContent =
      link.dataset.demoAccount;
    // Safari does not focus a clicked link, so name the place to return to.
    dialog.addEventListener("close", () => link.focus(), { once: true });
    dialog.showModal();
  });
document
  .getElementById("demo-account-close")
  .addEventListener("click", () => dialog.close());

// A shared link such as /demo#mission-detail points at content that appears once the
// sample records are in place.
const place = document.getElementById(location.hash.slice(1));
if (place) {
  const detail = document.getElementById("mission-detail");
  const go = () => {
    if (detail.hidden) return;
    observer.disconnect();
    if (place.tagName === "DETAILS") place.open = true;
    requestAnimationFrame(() => place.scrollIntoView({ block: "start" }));
  };
  const observer = new MutationObserver(go);
  observer.observe(detail, { attributes: true, attributeFilter: ["hidden"] });
  go();
}
