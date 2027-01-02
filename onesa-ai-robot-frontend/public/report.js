/** One inspection report on paper.
 *
 *  `paperReport` turns a recorded run into plain sentences. Only a finished run with
 *  every reading inside its limits and nothing to review may say so; every other
 *  ending names what is missing. `createReportPrinter` shows that page while the
 *  browser prints and leaves the console itself untouched. It sends no request.
 */
const node = (tag, text = "", className = "") => {
  const value = document.createElement(tag);
  value.textContent = text;
  if (className) value.className = className;
  return value;
};
const plain = (value) => {
  const text = String(value).replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const amount = (value, unit) => `${value.toFixed(3)} ${unit}`;
// A recorded value that could not be relied on is never shown like a good one.
const shown = (item, old = false) =>
  typeof item?.value === "number"
    ? amount(item.value, item.unit) +
      (old ? " (too old)" : item.quality === "good" ? "" : " (not usable)")
    : "No reading";
// A written month and a named time zone read the same in every country.
const moment = (date) =>
  new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeStyle: "full",
  }).format(date);
const instant = (seconds) => moment(new Date(seconds * 1000));

// The console speaks to the person who ran the inspection. Paper is read by others.
const causesOnPaper = {
  operator_cancel: "The operator cancelled this inspection.",
  operator_connection_lost:
    "Nobody was confirmed to be watching any more, so the simulator stopped the run.",
  session_revoked: "The operator’s session ended, so the run stopped.",
  operator_access_revoked: "The operator’s access changed, so the run stopped.",
  approval_authority_lost:
    "The approval could no longer be verified, so the run stopped.",
};
// The recorded reasons that are also true of a plan that never ran.
const withoutRun = new Set(["proposal_expired", "approval_expired", "operator_cancel"]);

function result({ outcome, started, passed, count, cause }) {
  if (passed)
    return {
      tone: "clear",
      headline: "Completed. All readings are inside their limits.",
      text: "The machine sensor confirmed each robot reading.",
    };
  if (outcome === "completed_normal" || outcome === "completed_findings")
    return {
      tone: "review",
      headline: count
        ? `Completed. ${count} ${count === 1 ? "finding needs" : "findings need"} a review.`
        : "Completed, but not every reading could be confirmed.",
      text: count ? "The findings are listed below." : "Check the readings below.",
    };
  if (outcome === "running")
    return {
      tone: "incomplete",
      // Without contact the run can already be over, so nothing claims that it runs.
      headline: "Not finished. There is no result yet.",
      text: "Print this report again when the inspection has ended.",
    };
  if (outcome === "awaiting_approval")
    return {
      tone: "incomplete",
      headline: "Waiting for approval. Nothing has run yet.",
      text: "This is a plan, not an inspection.",
    };
  const text =
    cause ||
    (started ? "The run did not reach its end." : "The plan was closed before anything ran.");
  if (outcome === "failed")
    return { tone: "incomplete", headline: "Failed. There is no result.", text };
  return {
    tone: "incomplete",
    headline: started
      ? "Stopped before the end. There is no result."
      : "Not carried out. There is no result.",
    text,
  };
}

// The same order of checks as the recorded rules: a reading that could not be
// assessed is never described as inside its limits. A run that ended early can already
// have compared its readings, so its rows say that there is no result, not why.
function inside(measure, observed, findings, complete) {
  const found = (kind) => findings.some((item) => item.kind === kind);
  if (typeof observed?.value !== "number" || observed.quality !== "good")
    return "Not checked: no usable reading";
  if (observed.unit !== measure.unit || found("unit_mismatch"))
    return "Not checked: wrong unit";
  if (findings.some(({ kind, telemetry_index }) => kind === "stale" && telemetry_index === null))
    return "Not checked: reading too old";
  if (!complete && !findings.length) return "No result";
  if (observed.value > measure.maximum) return "No, above the limit";
  if (observed.value < measure.minimum) return "No, below the limit";
  if (!complete) return "No result";
  return findings.length ? "Yes, but not confirmed" : "Yes";
}

function sentence(finding, measure, observed, remote) {
  const name = plain(finding.metric);
  const confirms = finding.telemetry_index !== null;
  switch (finding.kind) {
    case "threshold":
      return observed.value > measure.maximum
        ? `${name} was ${amount(observed.value, observed.unit)}. The highest allowed value is ${measure.maximum} ${measure.unit}.`
        : `${name} was ${amount(observed.value, observed.unit)}. The lowest allowed value is ${measure.minimum} ${measure.unit}.`;
    case "discrepancy":
      return `${name}: the robot read ${amount(observed.value, observed.unit)}, but the machine sensor reported ${amount(remote.value, remote.unit)}. They may differ by ${measure.discrepancy_tolerance} ${measure.unit} at most.`;
    case "missing":
      return confirms
        ? `${name}: the machine sensor gave no usable value, so it could not confirm the robot reading.`
        : `${name} could not be read, so it was not checked.`;
    case "stale":
      return confirms
        ? `${name}: the value from the machine sensor was too old to confirm the robot reading.`
        : `${name}: the robot reading was too old, so it was not checked.`;
    case "unit_mismatch": {
      const other = observed.unit === measure.unit ? remote : observed;
      return `${name} came in ${other.unit} instead of ${measure.unit}, so it was not checked.`;
    }
    default:
      return `${name}: ${finding.explanation}`;
  }
}

/** Everything the paper says about one run, as text. */
export function paperReport(
  { id, record, report },
  { operator = "", scenario = "", causes = {}, printed = new Date() } = {},
) {
  const { plan, outcome, findings, observations, telemetry } = record;
  const { asset } = plan;
  const complete =
    report.execution_complete === true && outcome.startsWith("completed_");
  const approval = record.events.find(({ kind }) => kind === "approved");
  const ending = record.events.findLast(
    ({ kind }) => kind === "interrupted" || kind === "failed",
  )?.detail;
  const reading = (list, metric) => list.find((item) => item.metric === metric);
  const rows = asset.measures.map((measure) => {
    const { metric, unit, minimum, maximum } = measure;
    const observed = reading(observations, metric);
    const remote = reading(telemetry, metric);
    const flagged = findings.filter((item) => item.metric === metric);
    // Stale is found by the comparison, or was already declared in an imported file.
    const old =
      remote?.declared_freshness === "stale" ||
      flagged.some(({ kind, telemetry_index }) => kind === "stale" && telemetry_index !== null);
    return [
      plain(metric),
      shown(observed),
      shown(remote, old),
      `${minimum} to ${maximum} ${unit}`,
      inside(measure, observed, flagged, complete),
    ];
  });
  const passed =
    complete &&
    outcome === "completed_normal" &&
    !findings.length &&
    rows.length > 0 &&
    rows.every((row) => row.at(-1) === "Yes");
  const imported = asset.context_kind === "reviewed_import";
  return {
    title: `Inspection report ${asset.name} ${id.slice(0, 8)} | Onesa Robot`,
    machine: asset.name,
    simulation: [
      "Simulation with sample data.",
      `No real machine was inspected and no real robot moved. The limits are examples, not limits from a factory.${imported ? " The machine sensor values come from an imported file. They are not live and were not verified." : ""}`,
    ],
    ...result({
      outcome,
      started: Boolean(record.started_at),
      passed,
      count: findings.length,
      cause:
        record.started_at || withoutRun.has(ending)
          ? causesOnPaper[ending] || causes[ending]
          : "",
    }),
    facts: [
      ["Machine", asset.name],
      ["Robot", `${plan.profile.name} (software only)`],
      [
        "Date and time",
        record.started_at
          ? instant(record.started_at)
          : `Not started. Planned on ${instant(plan.created_at)}`,
      ],
      [
        "Approved by",
        approval
          ? operator || "The signed-in operator"
          : "Nobody. This plan was not approved.",
      ],
      ...(approval ? [["Approved on", instant(approval.at)]] : []),
      ...(record.started_at
        ? [["Length of the run", `${Number(record.elapsed_seconds.toFixed(1))} of ${plan.duration_seconds} seconds`]]
        : []),
      ["Scenario", scenario || plain(plan.scenario)],
    ],
    columns: ["Reading", "Robot reading", "Machine sensor", "Limits", "Inside the limits?"],
    rows,
    findings: findings.map((finding) =>
      sentence(
        finding,
        reading(asset.measures, finding.metric),
        reading(observations, finding.metric),
        reading(telemetry, finding.metric),
      ),
    ),
    noFindings: passed
      ? "Nothing to review."
      : complete
        ? "No finding was recorded."
        : outcome === "running" || outcome === "awaiting_approval"
          ? "No finding has been recorded yet."
          : "No finding was recorded, but the inspection did not finish.",
    reference: [
      `Run ${id}`,
      `Plan fingerprint (SHA-256) ${record.plan_sha256}`,
      `Printed on ${moment(printed)}`,
    ],
  };
}

function paper(content) {
  const sheet = node("article");
  sheet.id = "print-report";
  const note = node("p", "", "paper-simulation");
  note.append(node("strong", content.simulation[0]), ` ${content.simulation[1]}`);
  const outcome = node("section", "", "paper-result");
  outcome.dataset.tone = content.tone;
  outcome.append(
    node("h2", "Result"),
    node("p", content.headline, "paper-headline"),
    node("p", content.text),
  );
  const facts = node("dl");
  for (const [name, value] of content.facts) {
    const pair = node("div");
    pair.append(node("dt", name), node("dd", value));
    facts.append(pair);
  }
  const table = node("table"),
    head = node("thead"),
    names = node("tr"),
    body = node("tbody");
  for (const name of content.columns) {
    const cell = node("th", name);
    cell.scope = "col";
    names.append(cell);
  }
  head.append(names);
  for (const [metric, ...values] of content.rows) {
    const row = node("tr"),
      name = node("th", metric);
    name.scope = "row";
    row.append(name, ...values.map((value) => node("td", value)));
    body.append(row);
  }
  table.append(head, body);
  const findings = node("section"),
    list = node("ul");
  list.append(...content.findings.map((text) => node("li", text)));
  findings.append(
    node("h2", "Findings"),
    content.findings.length ? list : node("p", content.noFindings),
  );
  const reference = node("div", "", "paper-reference");
  reference.append(...content.reference.map((text) => node("p", text)));
  // The page header's own brand mark is already loaded, so it is ready to print.
  const brand = document.querySelector(".site-header .onesa-lockup")?.cloneNode(true);
  sheet.append(
    ...(brand ? [brand] : []),
    node("h1", `Inspection report: ${content.machine}`),
    note,
    outcome,
    facts,
    node("h2", "Readings"),
    table,
    findings,
    reference,
  );
  return sheet;
}

// Long enough for a slow phone to open its print screen after the button.
const PRINT_START_MS = 1500;

/** Prints the open report instead of the console. `open` returns its text or null.
 *  `refused` is told true when the browser did not start to print, and otherwise false. */
export function createReportPrinter(open, refused) {
  const root = document.documentElement;
  let before = null,
    started = false,
    waiting = 0;
  const place = (left, top) => window.scrollTo({ left, top, behavior: "instant" });
  function clear() {
    clearTimeout(waiting);
    document.getElementById("print-report")?.remove();
    root.classList.remove("prints-report");
  }
  // The page stays in place after printing, out of sight: phones still draw it when
  // `afterprint` has already fired. The next print builds it again or removes it.
  function prepare() {
    const content = open();
    clear();
    if (!content) return null;
    document.body.append(paper(content));
    root.classList.add("prints-report");
    return content;
  }
  function begin() {
    started = true;
    refused(false);
    // The browser hides the console on paper, which can drop its focus and position.
    const now = {
      title: document.title,
      focus: document.activeElement,
      left: window.scrollX,
      top: window.scrollY,
    };
    const content = prepare();
    if (!content) return;
    // A page that is still gliding to its place would glide on from the wrong one.
    place(now.left, now.top);
    before ||= now;
    document.title = content.title; // The suggested name of a saved PDF.
  }
  function restore() {
    if (!before) return;
    const { title, focus, left, top } = before;
    before = null;
    document.title = title;
    if (focus?.isConnected && document.activeElement !== focus)
      focus.focus({ preventScroll: true });
    place(left, top);
  }
  window.addEventListener("beforeprint", begin);
  window.addEventListener("afterprint", restore);
  return {
    clear,
    print() {
      prepare();
      refused(false);
      started = false;
      window.print?.();
      // Browsers inside other apps have no print command, or one that does nothing.
      // A print screen that covers this page is a start as well.
      if (!started)
        waiting = setTimeout(() => {
          if (!document.hidden) refused(true);
        }, PRINT_START_MS);
    },
  };
}
