import assert from "node:assert/strict";
import test from "node:test";
import { GitHubKeychain } from "../server/github-keychain.js";

const denied = () => Object.assign(new Error("private native message must not escape"), { code: "NoStorageAccess" });
function fixture({ failWrite = false, failRead = false, mismatch = false, failDelete = false, absent = false } = {}) {
  let value: string | null = null;
  const references: string[] = [];
  let deletes = 0;
  const keychain = new GitHubKeychain("darwin", async reference => {
    references.push(reference);
    return {
      setPassword: async secret => { if (failWrite) throw denied(); value = secret; },
      getPassword: async () => { if (failRead) throw denied(); return mismatch ? "synthetic-mismatch" : value; },
      deleteCredential: async () => { deletes++; if (failDelete) throw denied(); value = null; return !absent; },
    };
  });
  return { keychain, references, deletes: () => deletes };
}
for (const absent of [false, true]) {
  test(`probe uses canonical deletion and accepts documented absent=${absent}`, async () => {
    const f = fixture({ absent });
    await f.keychain.probe(); await f.keychain.probe();
    assert.equal(f.deletes(), 2);
    assert.ok(f.references.every(reference => /^probe-/.test(reference)));
    assert.notEqual(f.references[0], f.references[1]);
  });
}
for (const stage of ["write", "read"] as const) {
  test(`${stage} failure survives an absent cleanup without raw native data`, async () => {
    const f = fixture({ failWrite: stage === "write", failRead: stage === "read", absent: true });
    await assert.rejects(f.keychain.probe(), error => {
      assert.ok(error instanceof Error);
      assert.match(error.message, new RegExp(`${stage} failed \\(NoStorageAccess\\)`));
      assert.doesNotMatch(error.message, /private native|probe cleanup failed/);
      return true;
    });
    assert.equal(f.deletes(), 1);
  });
}
test("readback mismatch still cleans up and blocks consent", async () => {
  const f = fixture({ mismatch: true });
  await assert.rejects(f.keychain.probe(), /readback did not match/);
  assert.equal(f.deletes(), 1);
});
test("real cleanup failure blocks success and preserves a primary failure", async () => {
  for (const failWrite of [false, true]) {
    const f = fixture({ failWrite, failDelete: true });
    await assert.rejects(f.keychain.probe(), error => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /probe cleanup failed \(NoStorageAccess\)/);
      if (failWrite) assert.match(error.message, /write failed \(NoStorageAccess\)/);
      assert.doesNotMatch(error.message, /private native/);
      return true;
    });
  }
});
test("disconnect deletion is idempotent but genuine storage rejection is not success", async () => {
  await fixture({ absent: true }).keychain.remove("synthetic-owned-reference");
  await assert.rejects(fixture({ failDelete: true }).keychain.remove("synthetic-owned-reference"),
    /GitHub is disabled.*disconnect cleanup failed/);
});
test("documented native canonical method exists without creating or probing a Keychain entry", async () => {
  const { AsyncEntry } = await import("@napi-rs/keyring");
  assert.equal(typeof AsyncEntry.prototype.deleteCredential, "function");
});
test("unavailable canonical deletion fails closed without guessing a native cause", async () => {
  let value = "";
  const keychain = new GitHubKeychain("darwin", async () => ({
    setPassword: async secret => { value = secret; }, getPassword: async () => value,
    get deleteCredential(): () => Promise<boolean> { throw new TypeError("Synthetic unavailable native method"); },
  }));
  await assert.rejects(keychain.probe(), /probe cleanup failed \(UnknownFailure\)/);
});
