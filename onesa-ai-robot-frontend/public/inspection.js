/** Mission views consume owned API records. Replay performs zero API requests. */
import { createOverview } from "./overview.js";
import { createReportPrinter, paperReport } from "./report.js";
const $ = (id) => document.getElementById(id);
const node = (tag, text, className) => {
  const value = document.createElement(tag);
  value.textContent = text;
  if (className) value.className = className;
  return value;
};
const title = (text) => String(text).replaceAll("_", " ");
const terminal = (record) =>
  !["awaiting_approval", "running"].includes(record.outcome);
const outcome = {
  awaiting_approval: "Awaiting approval",
  running: "Inspection running",
  completed_normal: "Completed · normal readings",
  completed_findings: "Completed · findings to review",
  interrupted: "Interrupted · not completed",
  failed: "Execution failed",
};
const instant = (value) =>
  new Date(value * 1000).toLocaleString(undefined, { timeZoneName: "short" });
const APPROVAL_WINDOW_SECONDS = 15;
const notPrinted =
  "This browser could not print the report. Open this page in Safari or Chrome.";
const label = (text) => {
  const value = title(text);
  return value.charAt(0).toUpperCase() + value.slice(1);
};
const readingColumns = ["Metric", "Observation", "Telemetry", "Reference range", "Result"];
// The readings table changes display on narrow screens, so its roles stay explicit.
const tableNode = (tag, role, text = "") => {
  const value = node(tag, text);
  value.setAttribute("role", role);
  return value;
};
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
// Plain-language causes for the backend's recorded interruption reasons. The
// recorded event remains authoritative; unknown reasons keep the generic text.
export const interruptions = {
  proposal_expired:
    "The 15-second approval window closed before approval, so nothing ran.",
  approval_expired:
    "The approval arrived after the plan expired, so nothing ran and the simulator stopped as a precaution.",
  operator_cancel: "You cancelled this inspection. Nothing further will run.",
  operator_stop: "Stop was pressed, so the run ended and the simulator stopped.",
  operator_connection_lost:
    "Supervision was lost (this page stopped confirming it was watching), so the simulator stopped the run.",
  session_revoked: "Your session ended, so the run stopped.",
  operator_access_revoked: "Your Robot access changed, so the run stopped.",
  identity_unavailable:
    "Onesa sign-in could not be checked, so the run stopped as a precaution.",
  approval_authority_lost:
    "Your approval could no longer be verified, so the run stopped.",
  scenario_interrupted:
    "This scenario interrupts the run on purpose, to show how an incomplete inspection is recorded.",
  process_restart: "The simulator service restarted, so the run stopped.",
  process_shutdown: "The simulator service shut down, so the run stopped.",
  storage_unavailable:
    "The run journal was unavailable, so the run stopped to protect its record.",
  journal_recovered:
    "The run journal was recovered, so the run stopped and was not resumed.",
  safety_gate:
    "The independent safety gate refused the motion, so the run failed safely.",
  mission_timeout: "The run exceeded its time limit, so it failed safely.",
  inspection_integrity:
    "The run's evidence could not be verified, so it failed safely.",
  watchdog_failure: "The safety watchdog reported a fault, so the run stopped.",
  actuator_failure:
    "The simulated actuator reported a fault, so the run stopped.",
};
const interruption = (record) =>
  [...record.events]
    .reverse()
    .find((event) => event.kind === "interrupted" || event.kind === "failed")
    ?.detail;
// Result column: a recorded finding for the metric is authoritative.
const findingResult = {
  threshold: "Outside reference range",
  discrepancy: "Observation and telemetry differ",
  missing: "Observation missing",
  stale: "Telemetry stale",
  unit_mismatch: "Incompatible units",
};
function pairs(element, values) {
  element.replaceChildren(
    ...values.flatMap(([label, value]) => [
      node("dt", label),
      node("dd", String(value)),
    ]),
  );
}
export function createInspection(client, { run, notice }) {
  let authenticated = false,
    epoch = 0,
    catalog = null,
    detail = null,
    status = null,
    missions = [],
    tasks = [],
    context = null,
    reading = false,
    lastHistory = 0,
    lastActive = null,
    historySignature = "",
    selected = "",
    session = "",
    humanoidMoving = false,
    playing = false,
    frame = 0,
    replayTime = null,
    approvalSeen = null,
    visible = true,
    playWhenVisible = false,
    // The scene shows the robot now. Only an active replay may draw the past.
    replaying = false;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const openRecord = (id) =>
    run(async () => {
      if (!(await open(id))) return;
      if (detail.record.outcome === "awaiting_approval") {
        // iPhone and iPad do not scroll to a field that a script focuses.
        $("mission-approval").scrollIntoView({ block: "start" });
        if (focusConfirmation({ preventScroll: true })) return;
      }
      $("mission-detail").scrollIntoView({ block: "start" });
      // Keyboard and screen-reader users continue at the record, not at the button.
      $("mission-title").focus({ preventScroll: true });
    }, "Recorded inspection opened.");
  // The approval window is short, so go straight to the field that confirms it.
  function focusConfirmation(options) {
    const field = $(
      client.authenticationMethod === "onesa"
        ? "mission-password-confirmed"
        : "mission-password",
    );
    field.focus(options);
    return document.activeElement === field;
  }
  const overview = createOverview(client, { openRecord });
  const showOverview = () => {
    if (status) overview.update({ status, missions, tasks, detail, catalog });
  };
  // The record of the open run can be finished a moment before the next status says
  // so. Its arm rests by then, so that status no longer means a run in progress.
  const runInProgress = () =>
    Boolean(status?.active) &&
    !(detail && terminal(detail.record) && status.active_task === detail.id);
  const scenarioName = (id) =>
    catalog?.scenarios.find((item) => item.id === id)?.label || label(id);
  // Paper shows the report this person has open. Without one it shows the page.
  const printer = createReportPrinter(
    () =>
      authenticated && detail && !$("mission-report").hidden
        ? paperReport(detail, {
            // Runs are listed only for the person who planned and approved them.
            operator: client.operatorName,
            scenario: scenarioName(detail.record.plan.scenario),
            causes: interruptions,
          })
        : null,
    (refused) => {
      if (refused) notice(notPrinted);
      else if ($("notice").textContent === notPrinted) notice("");
    },
  );
  function pause() {
    playing = playWhenVisible = false;
    cancelAnimationFrame(frame);
    $("replay-play").textContent = "Play replay";
  }
  function reset() {
    epoch++;
    authenticated = false;
    catalog = detail = status = context = null;
    missions = [];
    tasks = [];
    replaying = false;
    selected = session = "";
    humanoidMoving = false;
    reading = false;
    lastHistory = 0;
    lastActive = null;
    historySignature = "";
    pause();
    printer.clear();
    $("mission-detail").hidden = true;
    $("mission-empty").hidden = false;
    $("mission-approval").hidden = true;
    $("inspection-history").replaceChildren(
      node("li", "No inspection runs yet."),
    );
    $("mission-password").value = "";
    $("mission-error").textContent = "";
    $("context-file").value = "";
    $("context-summary").textContent = "";
    $("context-clear").hidden = true;
    $("inspection-skills").replaceChildren();
    for (const id of [
      "mission-reference",
      "mission-title",
      "mission-outcome",
      "mission-pending",
      "report-summary",
      "mission-provenance",
      "mission-steps",
      "mission-readings",
      "mission-findings",
      "mission-metrics",
      "mission-sources",
      "mission-limitations",
      "replay-events",
    ])
      $(id).replaceChildren();
    scene(0, null);
    overview.reset();
  }
  function scene(position, time) {
    if (Number.isFinite(position)) {
      $("scene-joint").setAttribute(
        "transform",
        `rotate(${(-position * 180) / Math.PI} 239 258)`,
      );
      $("scene-position").textContent =
        `${time === null ? "Observed joint" : "Replay calculation"}: ${position.toFixed(4)} rad`;
    }
  }
  function observe() {
    if (status && !replaying) scene(status.position_radians, null);
  }
  function replayPosition(record, time) {
    const p = record.plan,
      t = Math.min(
        1,
        Math.max(
          0,
          (time - p.motion_starts_at_seconds) / p.motion_duration_seconds,
        ),
      );
    return (
      p.start_radians +
      (p.target_radians - p.start_radians) *
        (10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5)
    );
  }
  function replay() {
    if (!detail || !terminal(detail.record)) return;
    const record = detail.record,
      time = Number($("replay-time").value);
    replayTime = time;
    $("replay-time-label").textContent = `${time.toFixed(2)} s`;
    if (replaying) scene(replayPosition(record, time), time);
    $("replay-events").replaceChildren(
      ...record.events
        .filter((e) => e.elapsed_seconds <= time)
        .map((e) =>
          node(
            "li",
            `${e.elapsed_seconds.toFixed(2)} s · ${title(e.kind)} · ${title(e.detail)}`,
          ),
        ),
    );
  }
  function play() {
    if (!detail || motion.matches || document.hidden) return;
    if (playing) {
      pause();
      return;
    }
    if (runInProgress()) {
      notice("A run is in progress. Play the replay when it ends.");
      return;
    }
    // The controls sit below a long report. Bring the scene back before it moves.
    if (!visible) {
      playWhenVisible = true;
      $("overview").scrollIntoView({ block: "start" });
      return;
    }
    playing = replaying = true;
    $("replay-play").textContent = "Pause replay";
    let previous = performance.now();
    if (Number($("replay-time").value) >= Number($("replay-time").max))
      $("replay-time").value = "0";
    function tick(now) {
      if (!playing || document.hidden || !visible) {
        pause();
        return;
      }
      const slider = $("replay-time");
      slider.value = String(
        Math.min(
          Number(slider.max),
          Number(slider.value) + (now - previous) / 1000,
        ),
      );
      previous = now;
      replay();
      if (Number(slider.value) >= Number(slider.max)) {
        pause();
        replaying = false;
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  function sources(record) {
    return [...record.observations, ...record.telemetry].map((o) =>
      node(
        "li",
        `${title(o.metric)} · ${title(o.source)} · ${o.source_ref} · ${instant(o.observed_at)} · quality ${o.quality} · original unit ${o.source_unit || o.unit} · declared freshness ${o.declared_freshness || "not applicable"} · connection ${o.declared_connection || "not applicable"}`,
      ),
    );
  }
  function guidance(value) {
    if (!detail || !value || value.stopped || value.active || client.canOperate === false)
      return null;
    if (detail.record.outcome === "awaiting_approval")
      return approvalAge() > APPROVAL_WINDOW_SECONDS
        ? "This inspection plan expired. Cancel it and generate a fresh plan."
        : client.authenticationMethod === "onesa" ? "Review the exact inspection plan and confirm approval within 15 seconds, or cancel." : "Review the inspection plan and confirm your password within 15 seconds, or cancel.";
    if (detail.record.outcome === "running")
      return "Waiting for the final recorded inspection result.";
    return "Review this inspection’s result and read-only replay, or create a new plan.";
  }
  function render() {
    if (!detail) return;
    const { record, report } = detail,
      p = record.plan,
      done = terminal(record);
    $("mission-empty").hidden = true;
    $("mission-detail").hidden = false;
    $("mission-reference").textContent =
      `Run ${detail.id.slice(0, 8)} · Plan ${p.version} · Scenario ${p.scenario_version}`;
    $("mission-title").textContent = p.title;
    const cause = interruption(record);
    $("mission-outcome").textContent = outcome[record.outcome];
    $("mission-outcome").dataset.outcome = record.outcome;
    $("mission-pending").textContent =
      record.outcome === "awaiting_approval"
        ? client.approvalHint ||
          (client.authenticationMethod === "onesa"
            ? "Review the steps and source context below. Confirm approval using your current Onesa MFA session."
            : "Review the steps and source context below. Password confirmation is required.")
        : record.outcome === "running"
          ? "Keep this page connected. Stop or cancel remains available."
          : record.outcome === "completed_findings"
            ? "The inspection executed successfully and found evidence to review. It did not issue a maintenance command."
            : record.outcome === "completed_normal"
              ? "Inspection complete. The recorded synthetic readings meet the reference comparison rules."
              : `${interruptions[cause] || "Execution did not complete."} Earlier runs never resume; generate a new plan to continue.`;
    const completed = new Set(
      record.events
        .filter((e) => e.kind === "step_completed")
        .map((e) => e.detail),
    );
    $("mission-steps").replaceChildren(
      ...p.steps.map((step) => {
        const skill = catalog?.skills.find((s) => s.id === step.skill_id);
        return node(
          "li",
          `${completed.has(step.skill_id) ? "✓ " : ""}${skill?.name || title(step.skill_id)}`,
          completed.has(step.skill_id) ? "step-complete" : "",
        );
      }),
    );
    pairs($("mission-provenance"), [
      ["Plan SHA-256", record.plan_sha256],
      ["Robot profile", `${p.profile.name} v${p.profile.version}`],
      ["Capabilities", p.profile.capabilities.join(", ")],
      ["Scenario / seed", `${p.scenario} / ${p.seed}`],
      [
        "Start → target",
        `${p.start_radians.toFixed(4)} → ${p.target_radians} rad`,
      ],
      [
        "Duration / timeout",
        `${p.duration_seconds} s / ${p.timeout_seconds} s`,
      ],
      ["Asset context", p.asset.context_kind],
      ["Source asset", p.asset.source_asset_id || p.asset.id],
      [
        "Source name / revision",
        `${p.asset.source_asset_name || "Synthetic reference"} / ${p.asset.source_asset_revision ?? p.asset.context_version}`,
      ],
      ["Source model", p.asset.source_model_id || "None"],
      ["Context source", p.asset.source],
      ["Imported file digest", p.asset.source_sha256 || "Not applicable"],
      ["Created", instant(p.created_at)],
    ]);
    $("mission-approval").hidden = record.outcome !== "awaiting_approval";
    approvalWindow();
    if (guidance(status)) $("next-step").textContent = guidance(status);
    $("mission-cancel").hidden = done;
    $("mission-report").hidden = !record.observations.length && !done;
    $("report-summary").textContent =
      outcome[record.outcome] +
      ". " +
      (report.execution_complete
        ? "Execution completed; findings and unknown evidence are listed below."
        : "Partial evidence only; this is not a completed inspection.");
    $("mission-readings").replaceChildren(
      ...p.asset.measures.map((m) => {
        const row = tableNode("tr", "row"),
          a = record.observations.find((o) => o.metric === m.metric),
          b = record.telemetry.find((o) => o.metric === m.metric),
          flagged = record.findings.filter((f) => f.metric === m.metric),
          result = flagged.length
            ? flagged
                .map((f) => findingResult[f.kind] || label(f.kind))
                .join(" · ")
            : report.execution_complete
              ? "No finding"
              : "Not assessed";
        for (const value of [
          label(m.metric),
          a?.value == null ? "Unavailable" : `${a.value.toFixed(3)} ${a.unit}`,
          b?.value == null ? "Unavailable" : `${b.value.toFixed(3)} ${b.unit}`,
          `${m.minimum}–${m.maximum} ${m.unit}`,
        ])
          row.append(tableNode("td", "cell", value));
        const cell = tableNode("td", "cell");
        cell.append(
          node(
            "span",
            result,
            flagged.length
              ? "reading-result reading-finding"
              : "reading-result",
          ),
        );
        row.append(cell);
        // Narrow screens show each reading as a card with its column names.
        [...row.cells].forEach((item, index) => (item.dataset.label = readingColumns[index]));
        row.dataset.result = flagged.length
          ? "finding"
          : report.execution_complete
            ? "clear"
            : "unknown";
        return row;
      }),
    );
    $("mission-findings").replaceChildren(
      ...(record.findings.length
        ? record.findings.map((f) =>
            node(
              "li",
              `${label(f.metric)} (${title(f.kind)}): ${f.explanation}`,
            ),
          )
        : [
            node(
              "li",
              report.execution_complete
                ? "No findings recorded."
                : "Comparison has not completed.",
            ),
          ]),
    );
    const metrics = report.metrics;
    pairs($("mission-metrics"), [
      ["Evaluation", metrics.scope],
      ["Recorded elapsed", `${metrics.elapsed_seconds.toFixed(2)} s`],
      [
        "Observation accuracy",
        metrics.accuracy_against_scenario === null
          ? "Not assessed"
          : `${metrics.correct_against_scenario} / ${metrics.expected_observations} scenario values`,
      ],
      ["Interventions", metrics.interventions],
      ["Recovery", title(metrics.recovery)],
    ]);
    $("mission-sources").replaceChildren(...sources(record));
    $("mission-limitations").replaceChildren(
      ...report.limitations.map((text) => node("li", text)),
    );
    $("mission-replay").hidden = !done;
    if (done) {
      const slider = $("replay-time"),
        // Round up to the slider's step: a clamped end would hide the final events.
        newMax = Math.min(30, Math.max(0.05, Math.ceil(record.elapsed_seconds * 20) / 20));
      slider.max = String(newMax);
      if (replayTime === null) slider.value = String(newMax);
      $("replay-play").disabled = motion.matches;
      $("replay-play").title = motion.matches
        ? "Reduced motion is enabled; use the replay position control."
        : "";
      replay();
    }
    observe();
    showOverview();
  }
  async function loadCatalog(current) {
    const data = await client.missionCatalog();
    if (current !== epoch || !authenticated) return;
    catalog = data;
    for (const [id, items, label] of [
      ["mission-profile", data.robots, "name"],
      ["mission-scenario", data.scenarios, "label"],
    ])
      $(id).replaceChildren(
        ...items.map((item) => {
          const option = node("option", item[label]);
          option.value = item.id;
          return option;
        }),
      );
    $("context-availability").textContent =
      data.asset_context_import === "enabled"
        ? "File import enabled. Imported telemetry remains a timestamped, untrusted snapshot; the execution stays synthetic."
        : "Import is disabled by runtime configuration. The complete standalone synthetic workflow is available.";
    $("context-form").hidden = data.asset_context_import !== "enabled";
    $("inspection-skills").replaceChildren(
      ...data.skills.map((skill) => {
        const article = document.createElement("article");
        article.append(
          node("h3", skill.name),
          node("p", `${skill.id} · v${skill.version}`),
          node("p", skill.completion_condition),
        );
        const extra = document.createElement("details");
        extra.append(node("summary", "Inputs, preconditions and limits"));
        for (const text of [
          ...skill.inputs,
          ...skill.preconditions,
          skill.operating_limits,
          `Timeout: ${skill.timeout_seconds} s`,
          ...skill.required_capabilities,
        ])
          extra.append(node("p", text));
        article.append(extra);
        return article;
      }),
    );
  }
  async function open(id) {
    pause();
    const current = epoch;
    const value = await client.mission(id);
    if (current !== epoch || !authenticated) return;
    selected = id;
    replayTime = null;
    replaying = false;
    detail = value;
    render();
    markSelected();
    return true;
  }
  function markSelected() {
    for (const button of $("inspection-history").querySelectorAll(
      "button[data-mission]",
    )) {
      const current = button.dataset.mission === selected;
      if (current) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
      button.closest("li")?.classList.toggle("selected-run", current);
    }
  }
  async function history(current) {
    const list = await client.missions();
    if (current !== epoch || !authenticated) return;
    lastHistory = performance.now();
    // The overview also renders after a failed read, so it only ever gets a list.
    missions = Array.isArray(list.missions) ? list.missions : [];
    const signature = JSON.stringify(list.missions);
    if (signature === historySignature) return;
    historySignature = signature;
    const root = $("inspection-history"),
      expanded = root.querySelector("details")?.open || false,
      focused = root.contains(document.activeElement)
        ? document.activeElement.dataset.mission
        : null;
    const items = list.missions.map((item) => {
      const li = document.createElement("li"),
        button = node(
          "button",
          `${item.asset} · ${scenarioName(item.scenario)} · ${outcome[item.outcome]}`,
          "secondary",
        );
      button.type = "button";
      button.dataset.mission = item.id;
      if (item.id === selected) {
        button.setAttribute("aria-current", "true");
        li.classList.add("selected-run");
      }
      button.addEventListener("click", () => openRecord(item.id));
      li.append(
        button,
        node("span", `${instant(item.created)} · ${plural(item.finding_count, "finding")} · ${item.id.slice(0, 8)}`),
      );
      return li;
    });
    if (items.length > 6) {
      const older = document.createElement("li"),
        disclosure = document.createElement("details"),
        list = document.createElement("ol");
      disclosure.open = expanded;
      list.append(...items.slice(6));
      disclosure.append(node("summary", `Show ${items.length - 6} older runs`), list);
      older.append(disclosure);
      root.replaceChildren(...items.slice(0, 6), older);
    } else root.replaceChildren(...(items.length ? items : [node("li", "No inspection runs yet. Create your first supervised run above.")]));
    if (focused) root.querySelector(`[data-mission="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    if (!selected && list.missions.length) await open(list.missions[0].id);
  }
  // Seconds since the plan was created. The server enforces the window; this
  // only guides the page. If this device's clock is clearly out of step with
  // the server's plan time, count from when this page first saw the plan.
  function approvalAge() {
    const now = Date.now() / 1000;
    if (approvalSeen?.id !== detail.id) approvalSeen = { id: detail.id, at: now };
    const age = now - detail.record.plan.created_at;
    return age < -1 || age > APPROVAL_WINDOW_SECONDS + 30
      ? now - approvalSeen.at
      : age;
  }
  function approvalWindow() {
    if (!detail || detail.record.outcome !== "awaiting_approval") return;
    const left = Math.max(
      0,
      Math.min(
        APPROVAL_WINDOW_SECONDS,
        Math.ceil(APPROVAL_WINDOW_SECONDS - approvalAge()),
      ),
    );
    const text = left
      ? `Approval window: ${left} s left`
      : "Approval window closed. Generate a fresh plan to try again.";
    if ($("mission-approval-timer").textContent !== text)
      $("mission-approval-timer").textContent = text;
    $("mission-approval-progress").value = left;
    $("mission-approval").dataset.window = left ? left <= 5 ? "closing" : "open" : "closed";
  }
  function updateReadiness() {
    const value = status;
    const ready = authenticated && value && !value.stopped && !value.active && client.canConfirm?.() !== false;
    if (value) $("mission-readiness").textContent = value.stopped
      ? "Stopped · reset required"
      : value.active
        ? "Running · supervised simulation"
        : "Ready · simulation only";
    $("mission-submit").disabled =
      !ready || !catalog || $("mission-form").getAttribute("aria-busy") === "true";
    const blocked = !authenticated
      ? ""
      : !value
        ? "Waiting for a current simulator observation."
        : client.canOperate === false
          ? "Your access is read-only. Ask a Robot administrator for operator access to run inspections."
          : value.stopped
            ? "The simulator is stopped. Reset the stop above to plan an inspection."
            : value.active
              ? "A simulation is running. Wait for its result, or press Stop simulation."
              : client.canConfirm?.() === false
                ? "Confirm your identity with MFA above to plan an inspection."
                : !catalog
                  ? "Loading the inspection catalogue…"
                  : "";
    if ($("mission-blocked").textContent !== blocked)
      $("mission-blocked").textContent = blocked;
    $("mission-blocked").hidden = !blocked;
    approvalWindow();
    $("mission-approve-submit").disabled =
      !ready ||
      $("mission-approval").getAttribute("aria-busy") === "true" ||
      !detail ||
      approvalAge() > APPROVAL_WINDOW_SECONDS;
  }
  // The list is read every few seconds. Read it at once when the task journal shows
  // that an open plan or run changed, or that a run this page did not start is active.
  function listIsBehind() {
    const active = status.active_task;
    if (active && active !== lastActive) {
      lastActive = active;
      if (!missions.some(({ id }) => id === active)) return true;
    }
    return missions.some(({ id, outcome }) => {
      const state = tasks.find((task) => task.id === id)?.state;
      return (
        (outcome === "awaiting_approval" && state && state !== "proposed") ||
        (outcome === "running" && state && state !== "running")
      );
    });
  }
  async function refresh(value, journal = []) {
    status = value;
    tasks = journal;
    if (runInProgress() && replaying) {
      pause();
      replaying = false;
    }
    if (listIsBehind()) lastHistory = 0;
    updateReadiness();
    if (!authenticated || reading) return;
    reading = true;
    $("mission-error").textContent = "";
    const current = epoch;
    try {
      if (!catalog) await loadCatalog(current);
      if (!authenticated || current !== epoch) return;
      updateReadiness();
      if (performance.now() - lastHistory > 5000 || !lastHistory)
        await history(current);
      if (selected && detail && !terminal(detail.record)) {
        const latest = await client.mission(selected);
        if (current !== epoch || !authenticated) return;
        detail = latest;
        if (terminal(detail.record)) {
          lastHistory = 0;
          notice(
            outcome[detail.record.outcome] + ". Review the recorded result.",
          );
        }
        render();
      }
      observe();
    } catch (error) {
      if (current === epoch) {
        if (error.status === 401) reset();
        $("mission-error").textContent =
          `Inspection evidence unavailable: ${error.message}`;
        $("mission-submit").disabled = true;
        $("mission-approve-submit").disabled = true;
      }
    } finally {
      if (current === epoch) {
        reading = false;
        showOverview();
      }
    }
  }
  $("mission-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const current = epoch,
      leaving = client.pending.signal;
    run(
      async () => {
        const value = await client
          .planMission({
            command_id: crypto.randomUUID(),
            asset_id: $("mission-asset").value,
            robot_profile_id: $("mission-profile").value,
            scenario: $("mission-scenario").value,
            seed: Number($("mission-seed").value),
            context_id: context?.id || null,
          })
          .catch((error) => {
            // Leaving the page loses the answer, but the plan may wait for approval.
            // No run stays selected then, so the return opens the newest one. Stop
            // also ends this request, but the page stays as it is.
            if (leaving.aborted && !client.supervisionPaused) selected = "";
            throw error;
          });
        if (current !== epoch || !authenticated) return;
        pause();
        detail = value;
        selected = value.id;
        replayTime = null;
        replaying = false;
        lastHistory = 0;
        render();
        focusConfirmation();
      },
      "Review the plan and approve within 15 seconds.",
      event.currentTarget,
    );
  });
  $("mission-approval").addEventListener("submit", (event) => {
    event.preventDefault();
    const password = $("mission-password").value,
      confirmed = Boolean($("mission-password-confirmed").checked),
      current = epoch,
      id = detail?.id,
      digest = detail?.record.plan_sha256;
    $("mission-password").value = "";
    $("mission-password-confirmed").checked = false;
    run(
      async () => {
        if (!id || !digest)
          throw new Error("Generate and review a current inspection plan.");
        const value = await client.approveMission(id, {
          ...(client.confirmation?.(password, confirmed) || {password}),
          expected_plan_sha256: digest,
        });
        if (current !== epoch || !authenticated) return;
        detail = value;
        render();
        // The approved run moves in the scene above the form that was just used.
        const watch = $("overview");
        if (watch.getBoundingClientRect().top < 0)
          watch.scrollIntoView({ block: "start" });
      },
      "Inspection running. Keep this page connected.",
      event.currentTarget,
    );
  });
  $("mission-cancel").addEventListener("click", () => {
    if (detail)
      run(
        () => client.cancel(detail.id),
        "Inspection cancelled; review the recorded result.",
      );
  });
  $("mission-print").addEventListener("click", () => {
    if (!detail) return;
    // The print window holds this page still. Supervision would be lost, and the
    // simulator would stop the work that is in progress.
    if (
      !terminal(detail.record) ||
      runInProgress() ||
      (humanoidMoving && $("humanoid").open)
    ) {
      notice("A run is in progress. Print the report when it ends.");
      return;
    }
    pause();
    printer.print();
  });
  window.addEventListener("onesa:humanoid-observed", (event) => {
    humanoidMoving = Boolean(event.detail.owns_active);
  });
  $("mission-export").addEventListener("click", () => {
    const current = epoch,
      id = detail?.id;
    if (!id) return;
    run(async () => {
      const exported = await client.exportMission(id);
      if (current !== epoch || !authenticated) return;
      const blob = new Blob([JSON.stringify(exported, null, 2) + "\n"], {
          type: "application/json",
        }),
        url = URL.createObjectURL(blob),
        link = document.createElement("a");
      link.href = url;
      link.download = `inspection-${id}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "Inspection JSON export started. Check your downloads.");
  });
  $("context-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const current = epoch;
    run(
      async () => {
        const file = $("context-file").files[0];
        if (!file || file.size > 240000)
          throw new Error("Choose a robotics/v1 JSON file up to 240 KB.");
        const value = await client.importContext({
          document: await file.text(),
          mapping: {
            temperature: $("context-temperature").value,
            pressure: $("context-pressure").value,
            vibration: $("context-vibration").value,
          },
        });
        if (current !== epoch || !authenticated) return;
        context = value;
        $("context-summary").textContent =
          `Imported ${value.asset.source_asset_id}. Review ${value.asset.imported_telemetry.map((o) => `${o.metric}: ${o.value ?? "missing"} ${o.unit}, ${instant(o.observed_at)}, ${o.quality}`).join("; ")}. Digest ${value.asset.source_sha256}. It will be included in the next plan; existing plans do not change.`;
        $("context-clear").hidden = false;
        $("context-file").value = "";
      },
      "Read-only context imported; review it before creating a new plan.",
      event.currentTarget,
    );
  });
  $("context-clear").addEventListener("click", () => {
    context = null;
    $("context-summary").textContent =
      "The next plan will use synthetic telemetry. Existing plans are unchanged.";
    $("context-clear").hidden = true;
  });
  $("replay-time").addEventListener("input", () => {
    pause();
    // A live run keeps the scene; the recorded events still follow the slider.
    replaying = !runInProgress();
    replay();
  });
  $("replay-play").addEventListener("click", play);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });
  motion.addEventListener("change", () => {
    pause();
    render();
  });
  const observer = new IntersectionObserver((entries) => {
    visible = entries.at(-1).isIntersecting;
    if (!visible) {
      if (playing) pause();
    } else if (playWhenVisible) {
      playWhenVisible = false;
      play();
    }
  });
  observer.observe($("inspection-svg"));
  window.addEventListener("pagehide", pause);
  return {
    refresh,
    reset,
    authenticate() {
      // A phone's print screen hides this page, like another tab does. The same
      // session finds it as it was: open run, replay position, focus and place. The
      // next observation reads the list and an unfinished run again. Leaving has
      // ended any humanoid motion. Another session starts with an empty page.
      if (authenticated && session === client.csrf) {
        epoch++;
        reading = humanoidMoving = false;
        lastHistory = 0;
        // Without a selected run, the next list opens the newest one, changed or not.
        if (!selected) historySignature = "";
        overview.resume();
        return;
      }
      reset();
      session = client.csrf;
      authenticated = true;
    },
    stale() {
      status = null;
      pause();
      $("mission-submit").disabled = true;
      $("mission-approve-submit").disabled = true;
      $("mission-readiness").textContent = "Disconnected · observation stale";
      overview.stale();
    },
    hasPending() {
      return (
        Boolean(detail && !terminal(detail.record)) ||
        tasks.some(({ state }) => state === "proposed")
      );
    },
    guidance,
  };
}
