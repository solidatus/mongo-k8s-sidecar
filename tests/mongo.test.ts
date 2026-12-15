import { MongoServerError } from "mongodb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { config } from "../src/config.js";
import { log } from "../src/log.js";
import { addNewReplSetMembers, initReplSet, renameReplSetMember } from "../src/mongo.js";
import { ReplSetConfig } from "../src/types.js";
import { sleep } from "../src/utils.js";

import type { Db } from "mongodb";
import type { MockInstance } from "vitest";

// The wait for a writable primary sleeps between polls; the tests only care how often, not how long
vi.mock("../src/utils.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/utils.js")>()),
  sleep: vi.fn(() => Promise.resolve()),
}));

const PORT = 27017;

const rsConfig = (hosts: string[], version: number = 3): ReplSetConfig => ({
  _id: "rs0",
  configsvr: false,
  members: hosts.map((host, i) => ({ _id: i, host })),
  version,
});

// replSetGetConfig hands back a fresh copy each time, the way a real round trip would: the
// production code mutates the config it is given, so a shared object would let the test's own
// fixture be edited out from under its assertions.
const fakeDb = (config: ReplSetConfig) => {
  const command = vi.fn((cmd: Record<string, unknown>) => {
    if ("replSetGetConfig" in cmd) {
      return Promise.resolve({ config: structuredClone(config) });
    }
    return Promise.resolve({ ok: 1 });
  });

  return { command, db: { admin: () => ({ command }) } as unknown as Db };
};

// The second command is the reconfig - the first is always the replSetGetConfig read
const reconfigArg = (command: ReturnType<typeof fakeDb>["command"]) => command.mock.calls[1]?.[0];

describe("renameReplSetMember", () => {
  const ip = `10.0.0.2:${PORT}`;
  const fqdn = `db-1.db.test-ns.svc.cluster.local:${PORT}`;
  const otherFqdn = `db-0.db.test-ns.svc.cluster.local:${PORT}`;

  it("moves only the named member onto the new host", async () => {
    const { command, db } = fakeDb(rsConfig([otherFqdn, ip, `10.0.0.3:${PORT}`]));

    await renameReplSetMember(db, ip, fqdn);

    expect(reconfigArg(command)).toMatchObject({
      replSetReconfig: {
        members: [
          { _id: 0, host: otherFqdn },
          { _id: 1, host: fqdn },
          { _id: 2, host: `10.0.0.3:${PORT}` },
        ],
      },
    });
  });

  it("keeps the member's _id, so mongod sees a moved member rather than a new one", async () => {
    const { command, db } = fakeDb(rsConfig([otherFqdn, ip]));

    await renameReplSetMember(db, ip, fqdn);

    const members = (reconfigArg(command) as { replSetReconfig: ReplSetConfig }).replSetReconfig.members;
    expect(members).toHaveLength(2);
    expect(members.find((m) => m.host === fqdn)?._id).toBe(1);
  });

  it("increments the config version by exactly one", async () => {
    const { command, db } = fakeDb(rsConfig([otherFqdn, ip], 7));

    await renameReplSetMember(db, ip, fqdn);

    expect(reconfigArg(command)).toMatchObject({ replSetReconfig: { version: 8 } });
  });

  it("passes force through to the reconfig", async () => {
    const { command, db } = fakeDb(rsConfig([otherFqdn, ip]));

    await renameReplSetMember(db, ip, fqdn, true);

    expect(reconfigArg(command)).toMatchObject({ force: true });
  });

  it("defaults to an unforced reconfig", async () => {
    const { command, db } = fakeDb(rsConfig([otherFqdn, ip]));

    await renameReplSetMember(db, ip, fqdn);

    expect(reconfigArg(command)).toMatchObject({ force: false });
  });

  it("reconfigs nothing when the member has already left the set", async () => {
    // The rename target came from a replSetGetStatus taken before this read - the member can be gone
    // by now, and reconfiguring on that stale view would resurrect it
    const { command, db } = fakeDb(rsConfig([otherFqdn]));

    await renameReplSetMember(db, ip, fqdn);

    expect(command).toHaveBeenCalledTimes(1);
  });

  it("reconfigs nothing when another member already holds the target host", async () => {
    // Two members on one host is a config mongod rejects, and writing it would take the set down.
    // The duplicate is the remove loop's job, not this one's.
    const { command, db } = fakeDb(rsConfig([otherFqdn, ip, fqdn]));

    await renameReplSetMember(db, ip, fqdn);

    expect(command).toHaveBeenCalledTimes(1);
  });

  it("reconfigs nothing when asked to rename a member onto its own host", async () => {
    const { command, db } = fakeDb(rsConfig([otherFqdn, fqdn]));

    await renameReplSetMember(db, fqdn, fqdn);

    expect(command).toHaveBeenCalledTimes(1);
  });
});

describe("initReplSet", () => {
  const host = `db-0.db.test-ns.svc.cluster.local:${PORT}`;

  const serverError = (code: number, message: string) => {
    const err = new MongoServerError({ message });
    err.code = code;
    return err;
  };

  // What mongod answers while the host given for member 0 does not resolve to this mongod
  const hostNotSelf = () =>
    serverError(
      93,
      "No host described in new configuration with {version: 1, term: 0} for replica set rs0 maps to this node",
    );

  // getCmdLineOpts answers with the replication options mongod was started with. replSetInitiate
  // answers from its queue in order, then succeeds once the queue is empty. hello does the same with
  // isWritablePrimary, or throws the queued error, and says writable once its queue is empty.
  const fakeInitDb = (
    replication: Record<string, unknown> | undefined,
    initiateErrors: Error[] = [],
    helloAnswers: (boolean | Error)[] = [],
  ) => {
    const command = vi.fn((cmd: Record<string, unknown>) => {
      if ("getCmdLineOpts" in cmd) {
        return Promise.resolve({ parsed: replication === undefined ? {} : { replication } });
      }
      if ("replSetInitiate" in cmd) {
        const err = initiateErrors.shift();
        return err === undefined ? Promise.resolve({ ok: 1 }) : Promise.reject(err);
      }
      if ("hello" in cmd) {
        const answer = helloAnswers.shift() ?? true;
        return answer instanceof Error ? Promise.reject(answer) : Promise.resolve({ isWritablePrimary: answer });
      }
      return Promise.reject(new Error(`unexpected command ${JSON.stringify(cmd)}`));
    });

    return { command, db: { admin: () => ({ command }) } as unknown as Db };
  };

  const initiateCalls = (command: ReturnType<typeof fakeInitDb>["command"]) =>
    command.mock.calls.map((call) => call[0]).filter((cmd) => "replSetInitiate" in cmd);

  const helloCalls = (command: ReturnType<typeof fakeInitDb>["command"]) =>
    command.mock.calls.map((call) => call[0]).filter((cmd) => "hello" in cmd);

  let warn: MockInstance<typeof log.warn>;

  beforeEach(() => {
    vi.mocked(sleep).mockClear();
    warn = vi.spyOn(log, "warn");
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it("initiates once with the given host as the only member, and reconfigs nothing after", async () => {
    // An empty initiate lets mongod write its own host name first and leaves the rename to a later
    // reconfig - a client that connects in between keeps a host name nothing else resolves
    const { command, db } = fakeInitDb({ replSet: "rs0" });

    await initReplSet(db, host);

    expect(initiateCalls(command)).toEqual([
      { replSetInitiate: { _id: "rs0", configsvr: false, members: [{ _id: 0, host }] } },
    ]);
    expect(command.mock.calls.some(([cmd]) => "replSetReconfig" in cmd)).toBe(false);
  });

  it("takes the set name from replication.replSetName when mongod was started from a config file", async () => {
    const { command, db } = fakeInitDb({ replSetName: "rs-from-file" });

    await initReplSet(db, host);

    expect(initiateCalls(command)[0]).toMatchObject({ replSetInitiate: { _id: "rs-from-file" } });
  });

  it("drops the seed list from a --replSet value given as name/seeds", async () => {
    const { command, db } = fakeInitDb({ replSet: "rs0/seed-a:27017,seed-b:27017" });

    await initReplSet(db, host);

    expect(initiateCalls(command)[0]).toMatchObject({ replSetInitiate: { _id: "rs0" } });
  });

  it.each([
    ["no replication options at all", undefined],
    ["an empty replSet", { replSet: "" }],
    ["a blank replSetName", { replSetName: "   " }],
  ])("refuses to initiate when mongod has %s", async (_, replication) => {
    const { command, db } = fakeInitDb(replication);

    await expect(initReplSet(db, host)).rejects.toThrow(/replica set name/);
    expect(initiateCalls(command)).toHaveLength(0);
  });

  it("names the missing role when the user may not read mongod's options", async () => {
    // getCmdLineOpts is in clusterMonitor, not in clusterManager, which covers the rest of init
    const unauthorized = serverError(13, "not authorized on admin to execute command { getCmdLineOpts: 1 }");
    const command = vi.fn((cmd: Record<string, unknown>) =>
      "getCmdLineOpts" in cmd ? Promise.reject(unauthorized) : Promise.resolve({ ok: 1 }),
    );
    const db = { admin: () => ({ command }) } as unknown as Db;

    const result = initReplSet(db, host);

    await expect(result).rejects.toThrow(/clusterMonitor/);
    await expect(result).rejects.toThrow(/not authorized on admin/);
    expect(command.mock.calls.some(([cmd]) => "replSetInitiate" in cmd)).toBe(false);
  });

  describe("with MONGODB_CONFIG_SVR on", () => {
    let previous: boolean;

    beforeEach(() => {
      previous = config.mongo.isConfigSvr;
      config.mongo.isConfigSvr = true;
    });

    afterEach(() => {
      config.mongo.isConfigSvr = previous;
    });

    it("initiates the set as a config server replica set", async () => {
      const { command, db } = fakeInitDb({ replSet: "rs0" });

      await initReplSet(db, host);

      expect(initiateCalls(command)[0]).toMatchObject({ replSetInitiate: { configsvr: true } });
    });
  });

  it("warns and returns after one attempt when mongod says the host does not map to it", async () => {
    // Retrying in place would keep the elected mongod without a config, and a peer that probes it
    // meanwhile sees no set and may run its own election. The next work cycle probes and elects again.
    const { command, db } = fakeInitDb({ replSet: "rs0" }, [hostNotSelf(), hostNotSelf()]);

    await expect(initReplSet(db, host)).resolves.toBeUndefined();

    expect(initiateCalls(command)).toHaveLength(1);
    expect(helloCalls(command)).toHaveLength(0);
    expect(sleep).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(host));
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/No host described in new configuration/));
  });

  it("throws any other server error at once, without retrying", async () => {
    // 23 is what a second initiate gets once another sidecar has already created the set
    const alreadyInitialized = serverError(23, "already initialized");
    const { command, db } = fakeInitDb({ replSet: "rs0" }, [alreadyInitialized]);

    await expect(initReplSet(db, host)).rejects.toBe(alreadyInitialized);
    expect(initiateCalls(command)).toHaveLength(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  describe("after the initiate succeeds", () => {
    // The next work cycle sees this pod as primary and reconfigs to add the other members. mongod
    // rejects that reconfig until the new primary is writable, so init waits for it.
    it("returns without sleeping when mongod is a writable primary at once", async () => {
      const { command, db } = fakeInitDb({ replSet: "rs0" });

      await initReplSet(db, host);

      expect(helloCalls(command)).toHaveLength(1);
      expect(sleep).not.toHaveBeenCalled();
    });

    it("polls hello until mongod is a writable primary", async () => {
      const { command, db } = fakeInitDb({ replSet: "rs0" }, [], [false, false, true]);

      await initReplSet(db, host);

      expect(helloCalls(command)).toHaveLength(3);
      expect(sleep).toHaveBeenCalledTimes(2);
      expect(warn).not.toHaveBeenCalled();
    });

    it("warns and returns after 20 polls when mongod never becomes writable", async () => {
      const { command, db } = fakeInitDb(
        { replSet: "rs0" },
        [],
        Array.from({ length: 25 }, () => false),
      );

      await expect(initReplSet(db, host)).resolves.toBeUndefined();

      expect(helloCalls(command)).toHaveLength(20);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/not yet a writable primary/));
    });

    it("warns and stops waiting when hello itself fails", async () => {
      const helloError = new Error("connection reset");
      const { command, db } = fakeInitDb({ replSet: "rs0" }, [], [helloError]);

      await expect(initReplSet(db, host)).resolves.toBeUndefined();

      expect(helloCalls(command)).toHaveLength(1);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/writable primary/), helloError);
    });

    it("does not poll hello when the initiate throws", async () => {
      const { command, db } = fakeInitDb({ replSet: "rs0" }, [serverError(23, "already initialized")]);

      await expect(initReplSet(db, host)).rejects.toThrow(/already initialized/);

      expect(helloCalls(command)).toHaveLength(0);
    });
  });
});

describe("addNewReplSetMembers", () => {
  const foreign = `db-0.db.src-ns.svc.cluster.local:${PORT}`;
  const ours = `db-0.db.test-ns.svc.cluster.local:${PORT}`;
  const peer = `db-1.db.test-ns.svc.cluster.local:${PORT}`;

  it("removes and adds in a single forced reconfig, one version up", async () => {
    const { command, db } = fakeDb(rsConfig([foreign], 4));

    await addNewReplSetMembers(db, [ours], [foreign], true);

    expect(command).toHaveBeenCalledTimes(2);
    expect(reconfigArg(command)).toMatchObject({
      force: true,
      replSetReconfig: { members: [{ host: ours }], version: 5 },
    });
  });

  it("gives every member of the new config its own _id once the removed ones are gone", async () => {
    // The removed members' _ids are free again by the time the new ones are numbered, so a duplicate
    // here would be a config mongod rejects outright
    const { command, db } = fakeDb(rsConfig([foreign, peer]));

    await addNewReplSetMembers(db, [ours, `db-2.db.test-ns.svc.cluster.local:${PORT}`], [foreign], true);

    const members = (reconfigArg(command) as { replSetReconfig: ReplSetConfig }).replSetReconfig.members;
    expect(members.map((m) => m.host)).toEqual([peer, ours, `db-2.db.test-ns.svc.cluster.local:${PORT}`]);
    expect(new Set(members.map((m) => m._id)).size).toBe(members.length);
  });
});
