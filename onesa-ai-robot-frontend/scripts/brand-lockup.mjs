// The Onesa product lockup for Robot: [Robot mark] onesa robot.
// Owner standard (2026-12-11): mark, heavy lowercase "onesa", then the small
// lowercase product name on the same baseline. This is the only definition;
// the build refuses any page whose header lockup differs from it. One
// accessible name covers the whole lockup, so its parts are hidden from
// assistive technology. The visible space keeps the label in the name.
export const robotLockup =
  '<a class="onesa-lockup" href="/" aria-label="Onesa Robot">' +
  '<img class="onesa-lockup-mark" src="/brand/icons/v1/onesa-robot.svg" alt="" width="32" height="32">' +
  '<span class="onesa-lockup-text" aria-hidden="true"><span class="onesa-lockup-word">onesa</span> <span class="onesa-lockup-product">robot</span></span>' +
  "</a>";
