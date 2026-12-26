/** Workspace overview: each robot's state, the current inspection and what needs attention.
 *
 *  It summarizes records the console already reads plus one occasional humanoid
 *  observation. It never sends a command, renews supervision or grants approval.
 */
const $ = (id) => document.getElementById(id);
const HUMANOID_INTERVAL = 15000;
// Every action asks for a fresh observation. Only a gap longer than this is a lost
// contact worth reporting here; the console disables its controls at once.
const CONTACT_GAP = 2000;
const deliberate = new Set([
  "operator_stop",
  "operator_cancel",
  "proposal_expired",
]);
const causes = {
  operator_connection_lost: "contact was lost",
  actuator_failure: "a simulated actuator reported a fault",
};
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const words = (value) => String(value).replaceAll("_", " ");

export function ago(seconds) {
  if (!Number.isFinite(seconds)) return "";
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${plural(Math.floor(seconds / 86400), "day")} ago`;
}

/** The inspection robot, from the verified simulator observation. */
export function robotCard(status, { detail, canOperate = true } = {}) {
  if (!status)
    return {
      tone: "unknown",
      state: "No contact",
      text: "Waiting for a current simulator observation.",
      meta: "",
    };
  const contact = Number.isFinite(status.sampled_at)
    ? `Online · last contact ${new Date(status.sampled_at * 1000).toLocaleTimeString()}`
    : "Online";
  if (status.stopped)
    return {
      tone: "attention",
      state: "Stopped",
      text: "Stopped for safety. Nothing runs until it is reset.",
      meta: contact,
      action: canOperate ? "Reset the robot" : "",
      target: "reset-form",
    };
  if (status.active_task)
    return {
      tone: "active",
      state: "Working",
      text:
        detail?.id === status.active_task
          ? `Inspecting ${detail.record.plan.asset.name || "the pump"}`
          : "Running a joint movement",
      meta: contact,
    };
  return {
    tone: "ready",
    state: "Ready",
    text: "Waiting for your next plan.",
    meta: contact,
    action: canOperate ? "Plan an inspection" : "",
    target: "mission-form",
  };
}

/** The inspection in progress, or otherwise the most recent one. */
export function inspectionCard({ status, missions, detail, catalog }, now) {
  const record = detail?.record;
  // Without contact the last known step could be long over, so it is not shown.
  if (!status && record && ["awaiting_approval", "running"].includes(record.outcome))
    return {
      tone: "unknown",
      state: "No contact",
      text: "The recorded result appears when contact returns.",
      meta: "",
    };
  if (record?.outcome === "awaiting_approval")
    return {
      tone: "active",
      state: "Waiting for you",
      text: "Your plan is ready to review and approve.",
      meta: `${record.plan.steps.length} steps`,
      action: "Review the plan",
      target: "mission-approval",
    };
  if (record?.outcome === "running") {
    const { steps } = record.plan;
    const done = record.events.filter(
      ({ kind }) => kind === "step_completed",
    ).length;
    const next = steps[Math.min(done, steps.length - 1)];
    const name =
      catalog?.skills.find(({ id }) => id === next?.skill_id)?.name ||
      words(next?.skill_id || "");
    return {
      tone: "active",
      state: "Running",
      text: name || "Inspection running",
      meta: `${done} of ${steps.length} steps done`,
      progress: steps.length ? done / steps.length : 0,
    };
  }
  const latest = missions[0];
  if (!latest)
    return {
      tone: "unknown",
      state: "None yet",
      text: "Your first inspection will appear here.",
      meta: "",
    };
  const base = {
    meta: ["Latest inspection", ago(now - latest.created)]
      .filter(Boolean)
      .join(" · "),
    mission: latest.id,
  };
  if (latest.outcome === "completed_findings")
    return {
      ...base,
      tone: "attention",
      state: "Needs review",
      text: `${latest.asset}: ${plural(latest.finding_count, "finding")} to review`,
      action: "Open the report",
    };
  if (latest.outcome === "completed_normal")
    return {
      ...base,
      tone: "ready",
      state: "No findings",
      text: `${latest.asset}: readings within the reference limits`,
      action: "Open the report",
    };
  if (["interrupted", "failed"].includes(latest.outcome))
    return {
      ...base,
      tone: "attention",
      state: "Not completed",
      text: `${latest.asset}: the run ended early`,
      action: "See what happened",
    };
  // The list can still show a run as open for a moment after it finished.
  return {
    ...base,
    tone: "active",
    state: "Updating",
    text: `${latest.asset}: waiting for the recorded result`,
  };
}

/** The humanoid, from its own observation. It shares Stop with the inspection robot. */
export function humanoidCard(value) {
  const open = { action: "Open the humanoid", target: "humanoid" };
  if (
    value?.mode !== "simulation" ||
    value.physical_actuation !== false ||
    typeof value.stopped !== "boolean"
  )
    return {
      ...open,
      tone: "unknown",
      state: "Not checked",
      text: "Open it to load its current state.",
      meta: "",
    };
  const joints = Object.keys(value.positions || {}).length;
  const meta = `Online · ${plural(joints, "simulated joint")}`;
  const last = Array.isArray(value.history) ? value.history.at(-1) : null;
  if (value.connection === "simulator_fault")
    return {
      ...open,
      tone: "attention",
      state: "Needs attention",
      text: "A simulated actuator reported a fault.",
      meta,
    };
  if (value.active_command)
    return {
      ...open,
      tone: "active",
      state: "Moving",
      text: "Running an approved motion.",
      meta,
    };
  if (value.pending)
    return {
      ...open,
      tone: "active",
      state: "Waiting for you",
      text: "A motion is ready to review.",
      meta,
    };
  if (last?.state === "cancelled" && !deliberate.has(last.reason))
    return {
      ...open,
      tone: "attention",
      state: "Needs attention",
      text: `The last motion ended early: ${causes[last.reason] || words(last.reason)}.`,
      meta,
    };
  if (value.stopped)
    return {
      ...open,
      tone: "unknown",
      state: "Stopped",
      text: "Stops and resets with the inspection robot.",
      meta,
    };
  return {
    ...open,
    tone: "ready",
    state: "Ready",
    text: "Waiting for a motion plan.",
    meta,
  };
}

export function createOverview(client, { openRecord }) {
  let epoch = 0,
    shown = null,
    humanoid = null,
    lastRead = -Infinity,
    wasStopped = null,
    gap;

  function show(name, card) {
    const root = $(`overview-${name}`);
    root.dataset.tone = card.tone;
    for (const part of ["state", "text", "meta"])
      if ($(`overview-${name}-${part}`).textContent !== card[part])
        $(`overview-${name}-${part}`).textContent = card[part];
    const action = $(`overview-${name}-action`);
    action.hidden = !card.action;
    if (card.action && action.textContent !== card.action)
      action.textContent = card.action;
    action.dataset.target = card.target || "";
    action.dataset.mission = card.mission || "";
  }

  function render() {
    if (!shown) return;
    const now = Date.now() / 1000;
    const cards = {
      robot: robotCard(shown.status, {
        detail: shown.detail,
        canOperate: client.canOperate !== false,
      }),
      inspection: inspectionCard(shown, now),
      humanoid: humanoidCard(shown.status ? humanoid : null),
    };
    for (const [name, card] of Object.entries(cards)) show(name, card);
    const progress = $("overview-inspection-progress");
    progress.hidden = cards.inspection.progress === undefined;
    progress.value = cards.inspection.progress || 0;
    const count = Object.values(cards).filter(
      ({ tone }) => tone === "attention",
    ).length;
    const text = !shown.status
      ? "Waiting for current information."
      : count
        ? `${count} ${count === 1 ? "thing needs" : "things need"} your attention.`
        : "Nothing needs your attention.";
    // This is a polite live region, so it only changes when the count does.
    if ($("overview-attention").textContent !== text)
      $("overview-attention").textContent = text;
    $("overview-attention").dataset.tone = count ? "attention" : "ready";
  }

  async function readHumanoid() {
    if (
      typeof client.humanoidState !== "function" ||
      performance.now() - lastRead < HUMANOID_INTERVAL
    )
      return;
    lastRead = performance.now();
    const current = epoch;
    try {
      const value = await client.humanoidState();
      if (current !== epoch) return;
      humanoid = value;
    } catch {
      // The console's own polling reports session and connection problems.
      if (current !== epoch) return;
      humanoid = null;
    }
    render();
  }

  // The open humanoid panel reads its state twice a second; reuse that.
  window.addEventListener("onesa:humanoid-observed", ({ detail }) => {
    if (!shown) return;
    humanoid = detail;
    lastRead = performance.now();
    render();
  });

  for (const name of ["robot", "inspection", "humanoid"])
    $(`overview-${name}-action`).addEventListener("click", ({ currentTarget }) => {
      const { mission, target } = currentTarget.dataset;
      if (mission) {
        openRecord(mission);
        return;
      }
      const place = $(target);
      if (!place) return;
      if (place.tagName === "DETAILS") place.open = true;
      place.scrollIntoView({ block: "start" });
      // Move keyboard and screen-reader users along with the page.
      place.querySelector("summary, select, input:not([hidden])")?.focus({
        preventScroll: true,
      });
    });

  return {
    update(value) {
      if (value.status) {
        clearTimeout(gap);
        gap = undefined;
      }
      shown = value;
      if (value.status) {
        if (wasStopped !== null && wasStopped !== value.status.stopped)
          lastRead = -Infinity;
        wasStopped = value.status.stopped;
        void readHumanoid();
      }
      render();
    },
    stale() {
      if (!shown?.status || gap) return;
      gap = setTimeout(() => {
        gap = undefined;
        if (shown) shown = { ...shown, status: null };
        render();
      }, CONTACT_GAP);
    },
    reset() {
      epoch++;
      clearTimeout(gap);
      gap = undefined;
      shown = humanoid = wasStopped = null;
      lastRead = -Infinity;
      for (const name of ["robot", "inspection", "humanoid"])
        show(name, { tone: "unknown", state: "Waiting", text: "", meta: "" });
      $("overview-inspection-progress").hidden = true;
      $("overview-attention").textContent = "";
    },
  };
}
