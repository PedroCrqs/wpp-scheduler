const { test, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wpp-scheduler-test-"));
process.chdir(tmpDir);

process.env.ACCOUNTS_JSON = JSON.stringify({
  account1: {
    myBsuid: "000@lid",
    generalGroups: ["gen@g.us"],
    specificGroups: [],
  },
});

const scheduledTasks = [];
const origModuleLoad = Module._load;
Module._load = function mockedLoad(request, parent, isMain) {
  if (request === "pg") {
    return {
      Pool: class MockPool {
        async query() {
          return { rowCount: 0, rows: [] };
        }
        async connect() {
          throw new Error("MockPool.connect not stubbed");
        }
      },
    };
  }
  if (request === "node-cron") {
    return {
      schedule(expr, fn, opts) {
        const task = {
          expr,
          fn,
          opts,
          destroyed: false,
          destroy() {
            this.destroyed = true;
          },
        };
        scheduledTasks.push(task);
        return task;
      },
    };
  }
  return origModuleLoad.call(this, request, parent, isMain);
};

const { QUEUE_PATH, SCHEDULE_PATH } = require(
  path.join(repoRoot, "src/config"),
);
const { toSPDate } = require(path.join(repoRoot, "src/helpers"));
const state = require(path.join(repoRoot, "src/state"));
const persistence = require(path.join(repoRoot, "src/persistence"));
const { pool } = require(path.join(repoRoot, "src/db"));
const scheduler = require(path.join(repoRoot, "src/scheduler"));
const { executeDispatch } = require(
  path.join(repoRoot, "src/dispatcher"),
);

Module._load = origModuleLoad;

after(() => {
  state.slotCronTasks.forEach((t) => t.destroy());
  state.slotCronTasks = [];
  state.resetCronTask?.destroy();
  state.resetCronTask = null;
  state.resetCronInitialized = false;
  process.chdir(repoRoot);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  scheduledTasks.length = 0;
  state.slotCronTasks.forEach((t) => t.destroy());
  state.slotCronTasks = [];
  state.resetCronTask?.destroy();
  state.resetCronTask = null;
  state.resetCronInitialized = false;
  state.todayQueue = [];
  state.dispatchesDone = 0;
  state.SCHEDULE = [];
  state.scheduleDate = null;
  state.watchdogScheduled = new Set();
  state.pendingDispatches = [];
  state.dispatchRunning = false;
  state.processedMessages.clear();
});

test("executeDispatch at slot 14 does not trigger premature dailyReset", async () => {
  const today = toSPDate();
  state.scheduleDate = today;
  state.SCHEDULE = Array.from({ length: 14 }, (_, i) =>
    `${String(9 + i).padStart(2, "0")}:10`,
  );
  state.todayQueue = Array.from({ length: 14 }, (_, i) => ({
    index: i,
    body: `Anúncio ${i + 1}`,
    preview: `Anúncio ${i + 1}`,
    receivedAt: new Date().toISOString(),
    dispatchedAt: i < 13 ? new Date().toISOString() : null,
    status: i < 13 ? "sent" : "waiting",
    neighborhood: "recreio",
    class: "RECREIO",
    targetGroups: ["gen@g.us"],
    sourceImovelID: null,
  }));
  state.dispatchesDone = 13;

  const sentMessages = [];
  state.client = {
    info: { wid: { _serialized: "self@c.us" } },
    getChatById: async () => ({
      name: "Grupo Teste",
      sendMessage: async (msg) => sentMessages.push(msg),
    }),
    sendMessage: async (_to, msg) => sentMessages.push(msg),
  };

  let dbCalled = false;
  const origConnect = pool.connect;
  pool.connect = async () => {
    dbCalled = true;
    throw new Error("DB should not be queried after slot 14");
  };

  try {
    await executeDispatch(13);
  } finally {
    pool.connect = origConnect;
  }

  assert.equal(dbCalled, false);
  assert.equal(state.dispatchesDone, 14);
  assert.equal(state.todayQueue.length, 14);
  assert.equal(state.todayQueue[13].status, "sent");
  assert.equal(state.resetCronInitialized, true);
  assert.ok(sentMessages.some((m) => m.includes("Disparo 14/14 concluído")));
  assert.ok(!sentMessages.some((m) => m.includes("Reset Acionado")));
});

async function runWithDbOutage(fn) {
  const origConnect = pool.connect;
  const origQuery = pool.query;
  pool.query = async () => ({ rowCount: 0, rows: [] });
  pool.connect = async () => {
    throw new Error("Simulated DB outage");
  };
  try {
    return await fn();
  } finally {
    pool.connect = origConnect;
    pool.query = origQuery;
  }
}

test("dailyReset(true) keeps midnight reset armed even if autoFeedQueue fails", async () => {
  scheduler.initResetScheduler();
  assert.equal(state.resetCronInitialized, true);
  const initialTask = state.resetCronTask;

  await assert.rejects(
    () => runWithDbOutage(() => scheduler.dailyReset(true)),
    /Simulated DB outage/,
  );

  assert.equal(state.resetCronInitialized, true);
  assert.equal(state.resetCronTask, initialTask);
  assert.equal(initialTask.destroyed, false);
  assert.equal(state.scheduleDate, toSPDate());
  assert.equal(state.SCHEDULE.length, 14);
});

test("dailyReset(false) destroys midnight reset cron", async () => {
  scheduler.initResetScheduler();
  assert.equal(state.resetCronInitialized, true);
  const initialTask = state.resetCronTask;

  await assert.rejects(
    () => runWithDbOutage(() => scheduler.dailyReset(false)),
    /Simulated DB outage/,
  );

  assert.equal(initialTask.destroyed, true);
  assert.equal(state.resetCronInitialized, false);
  assert.equal(state.resetCronTask, null);
});

test("checkMissedDispatches ignores stale scheduleDate from yesterday", async () => {
  const yesterday = toSPDate(Date.now() - 24 * 60 * 60 * 1000);
  state.scheduleDate = yesterday;
  state.SCHEDULE = Array.from({ length: 14 }, (_, i) =>
    `${String(9 + i).padStart(2, "0")}:00`,
  );
  state.todayQueue = [
    {
      index: 0,
      status: "waiting",
    },
  ];

  await scheduler.checkMissedDispatches();

  assert.equal(state.watchdogScheduled.size, 0);
  assert.equal(state.pendingDispatches.length, 0);
});

test("loadQueue and loadSchedule ignore yesterday files and accept today files", () => {
  const yesterdayIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const yesterdayDate = toSPDate(yesterdayIso);
  const todayDate = toSPDate();

  fs.writeFileSync(
    QUEUE_PATH,
    JSON.stringify([{ index: 0, status: "waiting", receivedAt: yesterdayIso }]),
  );
  fs.writeFileSync(
    SCHEDULE_PATH,
    JSON.stringify({ date: yesterdayDate, slots: ["09:00"] }),
  );

  assert.deepEqual(persistence.loadQueue(), []);
  assert.equal(persistence.loadSchedule(), null);

  fs.writeFileSync(
    QUEUE_PATH,
    JSON.stringify([
      { index: 0, status: "waiting", receivedAt: new Date().toISOString() },
    ]),
  );
  fs.writeFileSync(
    SCHEDULE_PATH,
    JSON.stringify({ date: todayDate, slots: ["09:15"] }),
  );

  assert.equal(persistence.loadQueue().length, 1);
  assert.deepEqual(persistence.loadSchedule(), {
    date: todayDate,
    slots: ["09:15"],
  });
});
