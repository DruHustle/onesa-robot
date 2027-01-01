/** Sample simulator for the public demo.
 *
 *  It runs in this browser tab and answers the console's requests from memory, with
 *  the same plans, steps, limits and wording as the Robot simulator. It holds invented
 *  sample data, opens no connection and forgets everything on reload.
 */
import reference from "./reference.js";

const { catalog, humanoid: model, steps, skills_sha256 } = reference;
const pump = catalog.assets[0];
const profile = catalog.robots[0];
const VERSION = "1.0.0";
const APPROVAL_SECONDS = 15;
const SUPERVISION_SECONDS = 3;
const TARGET = 0.1;
const DURATION = 6;
const MOTION_START = 1;
const MOTION_SECONDS = 2;
const OPERATOR = "demo_operator";
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const joints = new Map(model.joints.map((joint) => [joint.name, joint]));
const neutral = Object.fromEntries(model.joints.map(({ name }) => [name, 0]));
const round = (value) => Number(value.toFixed(4));
const compact = (value) => String(Number(value.toPrecision(6)));
const isObject = (value) => Boolean(value) && typeof value === "object";

function refuse(status, message) {
  throw Object.assign(new Error(message), { status });
}

async function digest(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

// The same smooth start-to-stop curve the simulator and the replay use.
function progress(elapsed, duration) {
  const t = Math.min(1, Math.max(0, elapsed / duration));
  return 10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5;
}

function withinLimits(distance, duration, velocity = 0.4, acceleration = 0.6) {
  return (
    (1.875 * distance) / duration <= velocity &&
    (5.774 * distance) / duration ** 2 <= acceleration
  );
}

// A small, repeatable variation per seed, so the same plan gives the same readings.
function variation(seed) {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return round((((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5) * 0.04);
}

function readings({ scenario, seed, asset }, startedAt) {
  const noise = variation(seed);
  const observed = {
    temperature: (scenario === "threshold" ? 86 : 46) + noise,
    pressure: (scenario === "discrepancy" ? 4.2 : 3.2) + noise,
    vibration: 2.1 + noise,
  };
  const remote = { ...observed };
  if (scenario === "discrepancy") remote.pressure = 2.7 + noise;
  const common = {
    source_unit: "",
    declared_freshness: "not_applicable",
    declared_connection: "not_applicable",
  };
  const observations = asset.measures.map(({ metric, unit }) => {
    const missing = scenario === "missing" && metric === "vibration";
    return {
      ...common,
      metric,
      value: missing ? null : round(observed[metric]),
      unit: scenario === "units" && metric === "pressure" ? "rpm" : unit,
      observed_at: startedAt + 3.5,
      source: "scenario_observation",
      source_ref: `scenario/${scenario}/v1/${seed}`,
      quality: missing ? "missing" : "good",
    };
  });
  const telemetry = asset.measures.map(({ metric, unit }) => ({
    ...common,
    metric,
    value: round(remote[metric]),
    unit,
    observed_at: startedAt - (scenario === "stale" ? 120 : 0),
    source: "synthetic_iot",
    source_ref: `synthetic-iot/p-101/v1/${seed}`,
    quality: "good",
  }));
  return { observations, telemetry };
}

function evaluate({ plan, observations, telemetry }, at) {
  return plan.asset.measures.flatMap((measure, index) => {
    const { metric, unit, minimum, maximum } = measure;
    const observed = observations[index];
    const remote = telemetry[index];
    const finding = (kind, explanation, compared = false) => ({
      metric,
      kind,
      rule_version: VERSION,
      explanation,
      observation_index: index,
      telemetry_index: compared ? index : null,
    });
    if (observed.value === null)
      return finding(
        "missing",
        "Observation is missing; this metric was not assessed",
      );
    if (observed.unit !== unit)
      return finding(
        "unit_mismatch",
        `Expected ${unit}; incompatible units prevent comparison`,
        true,
      );
    const found = [];
    if (observed.value < minimum || observed.value > maximum)
      found.push(
        finding(
          "threshold",
          `Observed ${compact(observed.value)} ${unit}; reference inspection range ${compact(minimum)}–${compact(maximum)} ${unit}`,
        ),
      );
    const difference = Math.abs(observed.value - remote.value);
    if (at - remote.observed_at > measure.stale_seconds)
      found.push(
        finding(
          "stale",
          "Telemetry is stale; it cannot confirm the observation",
          true,
        ),
      );
    else if (difference > measure.discrepancy_tolerance)
      found.push(
        finding(
          "discrepancy",
          `Observation and telemetry differ by ${compact(difference)} ${unit}; tolerance ${compact(measure.discrepancy_tolerance)} ${unit}`,
          true,
        ),
      );
    return found;
  });
}

async function planned({ id, scenario, seed, start, at }) {
  const plan = {
    mission_id: id,
    version: VERSION,
    task: "inspect_pump",
    title: "Inspect Pump P-101 and report abnormal readings",
    created_at: at,
    scenario,
    scenario_version: VERSION,
    seed,
    asset: pump,
    profile,
    skills_sha256,
    start_radians: start,
    target_radians: TARGET,
    motion_starts_at_seconds: MOTION_START,
    motion_duration_seconds: MOTION_SECONDS,
    duration_seconds: DURATION,
    timeout_seconds: 9,
    steps,
    observation_method: "deterministic_scenario/v1",
    physical_actuation: false,
  };
  return {
    schema_version: "onesa-robot-inspection/v1",
    plan,
    plan_sha256: await digest(plan),
    outcome: "awaiting_approval",
    started_at: null,
    elapsed_seconds: 0,
    events: [event(at, 0, "planned", "Awaiting operator review")],
    observations: [],
    telemetry: [],
    findings: [],
  };
}

function event(at, elapsed_seconds, kind, detail, actor = "system") {
  return { at, elapsed_seconds, kind, detail, actor };
}

function begin(record, at) {
  record.outcome = "running";
  record.started_at = at;
  record.events.push(
    event(at, 0, "approved", "Exact plan approved in the demo", OPERATOR),
    event(at, 0, "execution_started", "Sample simulation started"),
  );
}

// Moves a run to `elapsed` seconds. Returns true when the scenario interrupts it.
function advance(record, elapsed) {
  const { plan, started_at } = record;
  const interrupted = plan.scenario === "interrupted" && elapsed >= 3.5;
  const until = interrupted ? 3.5 : Math.min(elapsed, DURATION);
  const done = new Set(record.events.map(({ detail }) => detail));
  for (const { skill_id, completes_at_seconds: time } of plan.steps) {
    if (time > until || done.has(skill_id)) continue;
    if (skill_id === "observe_numeric")
      Object.assign(record, readings(plan, started_at));
    if (skill_id === "compare_numeric")
      record.findings = evaluate(record, started_at + time);
    record.events.push(
      event(started_at + time, time, "step_completed", skill_id),
    );
  }
  record.elapsed_seconds = until;
  if (!interrupted && until >= DURATION) {
    const found = record.findings.length > 0;
    record.outcome = found ? "completed_findings" : "completed_normal";
    record.events.push(
      event(
        started_at + DURATION,
        DURATION,
        "completed",
        found ? "Inspection completed with findings" : "Inspection completed",
      ),
    );
  }
  return interrupted;
}

function interrupt(record, reason, at) {
  if (!["awaiting_approval", "running"].includes(record.outcome)) return;
  record.outcome = "interrupted";
  record.events.push(event(at, record.elapsed_seconds, "interrupted", reason));
}

function report(record) {
  const { plan, observations, outcome } = record;
  const expected = readings(plan, plan.created_at).observations;
  const correct = observations.filter(
    ({ value, unit }, index) =>
      value !== null &&
      value === expected[index].value &&
      unit === expected[index].unit,
  ).length;
  const complete = outcome.startsWith("completed_");
  const open = ["awaiting_approval", "running"].includes(outcome);
  return {
    run_id: plan.mission_id,
    plan_sha256: record.plan_sha256,
    asset: plan.asset,
    outcome,
    execution_complete: complete,
    findings: record.findings,
    observations,
    telemetry: record.telemetry,
    metrics: {
      scope: "synthetic scenario evaluation",
      elapsed_seconds: record.elapsed_seconds,
      assessed_observations: observations.filter(({ value }) => value !== null)
        .length,
      expected_observations: 3,
      correct_against_scenario: correct,
      accuracy_against_scenario: observations.length ? correct / 3 : null,
      interventions: record.events.filter(({ kind }) => kind === "interrupted")
        .length,
      recovery: open
        ? "not_yet_assessed"
        : complete
          ? "not_required"
          : "explicit_new_run_required",
    },
    limitations: [
      "This is the public demo: the run, its readings and its times are sample data",
      "Reference limits and scenario readings are synthetic; they are not factory acceptance limits",
      "Observations are scenario values, not camera recognition, OCR or model inference",
      "Calculated synthetic motion and visual animation are not validated physics simulation",
      "No physical controller, autonomous remediation or external maintenance write",
    ],
    replay: {
      read_only: true,
      motion_model: "quintic_synthetic_joint/v1",
      events: record.events,
    },
  };
}

// Recent sample runs, newest first. Times count back from the moment the demo opens.
const recentRuns = [
  ["5a9d3c10", "threshold", 118, 14 * MINUTE],
  ["c27f81be", "normal", 117, 3 * HOUR],
  ["91e4d6a3", "stale", 116, 7 * HOUR],
  ["3fb80c52", "normal", 115, DAY],
  ["e6047d19", "interrupted", 114, DAY + 4 * HOUR],
  ["78ac25f4", "discrepancy", 113, 2 * DAY],
  ["0d53b9e7", "normal", 112, 3 * DAY],
  ["b41c6f08", "missing", 111, 4 * DAY],
];
const sampleId = (prefix, seed) => `${prefix}-0000-4000-8000-000000000${seed}`;

export function createSimulator({ clock = () => Date.now() / 1000 } = {}) {
  let stopped = false;
  let position = -0.3;
  let tasks = [];
  let active = null;
  const body = {
    revision: 7,
    positions: { ...neutral },
    velocities: { ...neutral },
    pending: null,
    active: null,
    history: [],
  };

  async function prepare() {
    const now = clock();
    for (const [prefix, scenario, seed, age] of recentRuns) {
      const id = sampleId(prefix, seed);
      const at = now - age;
      const record = await planned({ id, scenario, seed, start: -0.3, at });
      begin(record, at + 6);
      if (advance(record, DURATION))
        interrupt(record, "scenario_interrupted", at + 9.5);
      const complete = record.outcome.startsWith("completed_");
      tasks.push({
        id,
        state: complete ? "completed" : "cancelled",
        reason: complete ? record.outcome : "scenario_interrupted",
        created: at,
        position: TARGET,
        record,
      });
    }
    // The arm was parked again after the latest inspection.
    tasks.unshift({
      id: sampleId("d8126be5", 119),
      state: "completed",
      reason: "operator_approved",
      created: now - 9 * MINUTE,
      position,
      record: null,
    });
    // One humanoid motion ended early, which is what the overview asks about.
    const targets = {
      ...neutral,
      head_yaw: 0.35,
      left_arm_shoulder_roll: 0.3,
      right_arm_shoulder_roll: -0.8,
      right_arm_elbow: 0.9,
    };
    const request = {
      command_id: sampleId("4c70fa92", 110),
      issued_at: now - 40 * MINUTE,
      duration_seconds: 6,
      targets,
    };
    const plan = await motionPlan(request, { ...neutral }, targets, 5);
    body.history.push({
      ...plan,
      state: "cancelled",
      reason: "operator_connection_lost",
    });
    moveBody(plan, 3.8);
    body.velocities = { ...neutral };
  }

  async function motionPlan(request, start, targets, revision) {
    const plan = { request, model_id: model.model_id, revision, start, targets };
    return {
      ...plan,
      plan_sha256: await digest(plan),
      state: "proposed",
      reason: "review_required",
    };
  }

  function moveBody(plan, elapsed) {
    const share = progress(elapsed, plan.request.duration_seconds);
    for (const name of joints.keys())
      body.positions[name] =
        plan.start[name] + (plan.targets[name] - plan.start[name]) * share;
  }

  function endBodyMotion(state, reason) {
    const plan = body.active?.plan || body.pending;
    body.active = body.pending = null;
    body.velocities = { ...neutral };
    body.revision++;
    if (plan) body.history.push({ ...plan, state, reason });
  }

  // Stop and lost supervision end all work at once. Nothing resumes by itself.
  function endAll(reason, at, latch) {
    endBodyMotion("cancelled", reason);
    for (const task of tasks) {
      if (!["proposed", "running"].includes(task.state)) continue;
      task.state = "cancelled";
      task.reason = reason;
      if (task.record) interrupt(task.record, reason, at);
    }
    active = null;
    if (latch) stopped = true;
  }

  // Bring the simulation up to the current time before answering a request.
  function settle(now) {
    for (const task of tasks)
      if (
        task.state === "proposed" &&
        now - task.issued_at > APPROVAL_SECONDS
      ) {
        task.state = "cancelled";
        task.reason = "proposal_expired";
        if (task.record)
          interrupt(
            task.record,
            "proposal_expired",
            task.issued_at + APPROVAL_SECONDS,
          );
      }
    if (body.pending && now - body.pending.request.issued_at > APPROVAL_SECONDS)
      endBodyMotion("cancelled", "proposal_expired");
    if (active) settleTask(now);
    if (body.active) settleBody(now);
  }

  function settleTask(now) {
    const { task, start, started } = active;
    const supervised = active.heartbeat + SUPERVISION_SECONDS;
    const until = Math.min(now, supervised);
    const elapsed = until - started;
    const share = task.record
      ? progress(elapsed - MOTION_START, MOTION_SECONDS)
      : progress(elapsed, task.duration);
    position = start + (task.target - start) * share;
    task.position = position;
    if (task.record) {
      if (advance(task.record, elapsed)) {
        endAll("scenario_interrupted", started + 3.5, true);
        return;
      }
      if (task.record.outcome !== "running") {
        task.state = "completed";
        task.reason = task.record.outcome;
        active = null;
        return;
      }
    } else if (elapsed >= task.duration) {
      task.state = "completed";
      active = null;
      return;
    }
    if (now > supervised) endAll("operator_connection_lost", supervised, true);
  }

  function settleBody(now) {
    const { plan, started, heartbeat } = body.active;
    const supervised = heartbeat + SUPERVISION_SECONDS;
    const elapsed = Math.min(now, supervised) - started;
    moveBody(plan, elapsed);
    if (elapsed >= plan.request.duration_seconds)
      endBodyMotion("completed", "target_reached");
    else if (now > supervised)
      endAll("operator_connection_lost", supervised, true);
  }

  function requireIdle({ proposals = false } = {}) {
    if (stopped) refuse(409, "The simulator is stopped. Reset it first.");
    if (
      active ||
      body.active ||
      body.pending ||
      (proposals && tasks.some(({ state }) => state === "proposed"))
    )
      refuse(409, "Finish or cancel the current simulation first.");
  }

  function requireConfirmation(value) {
    if (value?.confirmed !== true)
      refuse(422, "Tick the confirmation before you continue.");
  }

  const summary = ({ id, state, reason, created, position: at }) => ({
    id,
    state,
    reason,
    created,
    position: at,
  });
  const detail = ({ id, state, record }) => ({
    id,
    state,
    record,
    report: report(record),
  });

  function find(id, inspection) {
    const task = tasks.find((item) => item.id === id);
    if (!task || (inspection && !task.record))
      refuse(404, "This run is not in the demo.");
    return task;
  }

  function start(task, now) {
    task.state = "running";
    task.reason = "operator_approved";
    if (task.record) begin(task.record, now);
    active = { task, start: position, started: now, heartbeat: now };
  }

  function approve(id, value, now, inspection) {
    const task = find(id, inspection);
    requireConfirmation(value);
    if (task.state !== "proposed")
      refuse(409, "This plan can no longer be approved. Create a new one.");
    if (inspection && value.expected_plan_sha256 !== task.record.plan_sha256)
      refuse(409, "Review and approve this exact plan.");
    if (stopped || active || body.active || body.pending)
      refuse(409, "The simulator is stopped or already running.");
    // The joint can move between a plan and its approval, so check the start again.
    if (task.record && Math.abs(task.record.plan.start_radians - position) > 1e-12)
      refuse(422, "The joint has moved since this plan was made. Create a new plan.");
    if (!task.record && !withinLimits(Math.abs(task.target - position), task.duration))
      refuse(422, "This movement is now too fast for the joint limits. Create a new proposal.");
    start(task, now);
    return task;
  }

  const reads = {
    "/api/v1/auth/me": () => ({
      name: "Demo operator",
      role: "operator",
      csrf: "sample-data",
      authentication_method: "onesa",
      confirmation_expires_at: Number.MAX_SAFE_INTEGER,
      global_administrator: false,
    }),
    "/api/v1/status": (now) => ({
      mode: "simulation",
      physical_actuation: false,
      stopped,
      position_radians: position,
      operator: "Demo operator",
      active_task: active?.task.id || null,
      active: Boolean(active),
      sampled_at: now,
      deployment_environment: "demo",
      capabilities: {
        edge_telemetry: "simulation_connected",
        ros2: "not_connected",
        camera: "not_connected",
        stt: "not_configured",
        vlm: "not_configured",
        tts: "not_configured",
        vla: "not_configured",
      },
    }),
    "/api/v1/tasks": () => ({ tasks: tasks.map(summary) }),
    "/api/v1/missions/catalog": () => ({ ...catalog, robots: [profile] }),
    "/api/v1/missions": () => ({
      missions: tasks
        .filter(({ record }) => record)
        .map(({ id, state, created, record }) => ({
          id,
          state,
          created,
          asset: record.plan.asset.name,
          scenario: record.plan.scenario,
          outcome: record.outcome,
          finding_count: record.findings.length,
        })),
      history_window: "most_recent_50_tasks",
    }),
    "/api/v1/humanoid/model": () => model,
    "/api/v1/humanoid/state": (now) => ({
      model_id: model.model_id,
      mode: "simulation",
      physical_actuation: false,
      connection: "simulated_actuators",
      stopped,
      revision: body.revision,
      positions: body.positions,
      velocities: body.velocities,
      active_command: body.active?.plan.request.command_id || null,
      active: Boolean(body.active),
      owns_active: Boolean(body.active),
      pending: body.pending,
      history: body.history,
      sampled_at: now,
      retention: "bounded-process-memory; no restart replay",
    }),
  };

  const writes = {
    "/api/v1/heartbeat": (_, now) => {
      if (active) active.heartbeat = now;
      return { status: "received", physical_actuation: false };
    },
    "/api/v1/stop": (_, now) => {
      endAll("operator_stop", now, true);
      return { status: "stopped", physical_actuation: false };
    },
    "/api/v1/reset": (value) => {
      requireConfirmation(value);
      if (!stopped) refuse(409, "The simulator is not stopped.");
      stopped = false;
      return { status: "reset", physical_actuation: false };
    },
    "/api/v1/tasks": (value, now) => {
      requireIdle();
      const { command_id: id, target_radians: target } = value;
      const duration = value.duration_seconds;
      if (!(Math.abs(target) <= 1) || !(duration >= 1 && duration <= 10))
        refuse(422, "Choose a target from −1 to 1 and a duration of 1 to 10 seconds.");
      if (!withinLimits(Math.abs(target - position), duration))
        refuse(422, "This movement is too fast for the joint limits. Choose a longer duration.");
      tasks.unshift({
        id,
        state: "proposed",
        reason: "awaiting_operator",
        created: now,
        issued_at: now,
        position: 0,
        target,
        duration,
        record: null,
      });
      return { id, state: "proposed" };
    },
    "/api/v1/missions": async (value, now) => {
      requireIdle();
      const { command_id: id, scenario, seed } = value;
      if (!catalog.scenarios.some((item) => item.id === scenario))
        refuse(422, "Choose one of the listed scenarios.");
      if (!withinLimits(Math.abs(TARGET - position), MOTION_SECONDS))
        refuse(422, "The joint is too far from the inspection position to move there safely. Move it closer to 0.1 rad in Diagnostics first.");
      const record = await planned({ id, scenario, seed, start: position, at: now });
      const task = {
        id,
        state: "proposed",
        reason: "awaiting_operator",
        created: now,
        issued_at: now,
        position: 0,
        target: TARGET,
        duration: DURATION,
        record,
      };
      tasks.unshift(task);
      return detail(task);
    },
    "/api/v1/humanoid/heartbeat": (value, now) => {
      if (body.active?.plan.request.command_id !== value.command_id)
        refuse(409, "This humanoid motion is not running.");
      body.active.heartbeat = now;
      return { status: "received", physical_actuation: false };
    },
    "/api/v1/humanoid/proposals": async (value) => {
      requireIdle({ proposals: true });
      const targets = { ...body.positions };
      for (const [name, target] of Object.entries(value.targets)) {
        const joint = joints.get(name);
        if (!joint || !(target >= joint.lower && target <= joint.upper))
          refuse(422, "One joint target is outside its limits.");
        const distance = Math.abs(target - targets[name]);
        if (!withinLimits(distance, value.duration_seconds, joint.velocity, joint.acceleration))
          refuse(422, "This motion is too fast for the joint limits. Choose a longer duration.");
        targets[name] = target;
      }
      body.pending = await motionPlan(
        value,
        { ...body.positions },
        targets,
        body.revision,
      );
      return body.pending;
    },
  };

  // Paths that carry one record's own reference.
  const patterns = [
    [/^\/api\/v1\/missions\/([^/]+)(\/export)?$/, "read", (id) => detail(find(id, true))],
    [
      /^\/api\/v1\/missions\/([^/]+)\/approve$/,
      "write",
      (id, value, now) => detail(approve(id, value, now, true)),
    ],
    [
      /^\/api\/v1\/tasks\/([^/]+)\/approve$/,
      "write",
      (id, value, now) => summary(approve(id, value, now, false)),
    ],
    [
      /^\/api\/v1\/tasks\/([^/]+)\/cancel$/,
      "write",
      (id, _, now) => {
        const task = find(id, false);
        if (task.state === "completed")
          refuse(409, "The task has already completed");
        if (task.state === "running") endAll("operator_cancel", now, true);
        else if (task.state === "proposed") {
          task.state = "cancelled";
          task.reason = "operator_cancel";
          if (task.record) interrupt(task.record, "operator_cancel", now);
        }
        return { status: "cancelled", physical_actuation: false };
      },
    ],
    [
      /^\/api\/v1\/humanoid\/proposals\/([^/]+)\/approve$/,
      "write",
      (id, value, now) => {
        requireConfirmation(value);
        const plan = body.pending;
        if (
          stopped ||
          plan?.request.command_id !== id ||
          plan.plan_sha256 !== value.expected_plan_sha256
        )
          refuse(409, "Review the current humanoid plan before approval.");
        plan.state = "running";
        plan.reason = "operator_approved";
        body.pending = null;
        body.active = { plan, started: now, heartbeat: now };
        body.revision++;
        return plan;
      },
    ],
  ];

  const prepared = prepare();

  /** Answer one console request. The value is a copy, as it would be over a network. */
  return async function handle(path, value) {
    await prepared;
    const now = clock();
    settle(now);
    const kind = value === undefined ? "read" : "write";
    const exact = kind === "read" ? reads[path] : writes[path];
    if (exact)
      return structuredClone(
        await (kind === "read" ? exact(now) : exact(value, now)),
      );
    for (const [pattern, use, answer] of patterns) {
      const match = use === kind && pattern.exec(path);
      if (match)
        return structuredClone(
          answer(decodeURIComponent(match[1]), isObject(value) ? value : {}, now),
        );
    }
    return refuse(404, "This part of Onesa Robot needs an account.");
  };
}
