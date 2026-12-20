import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  assertSameImage,
  imageManifestDigest,
  latestCycloneDxReferrer,
  nodeVersionFromEnv,
  sbomCacheKey,
} from "./deployed-sbom.mjs";

const script = fileURLToPath(new URL("./deployed-sbom.mjs", import.meta.url));

const amd64 = "sha256:" + "a".repeat(64);
const attestation = "sha256:" + "b".repeat(64);
const pushed = "sha256:" + "c".repeat(64);
const config = "sha256:" + "d".repeat(64);

const index = (mediaType) => ({
  mediaType,
  manifests: [
    { digest: amd64, platform: { architecture: "amd64", os: "linux" } },
    {
      digest: attestation,
      platform: { architecture: "unknown", os: "unknown" },
      annotations: { "vnd.docker.reference.type": "attestation-manifest" },
    },
  ],
});

const referrer = (digest, created, artifactType = "application/vnd.cyclonedx+json") => ({
  digest,
  artifactType,
  annotations: { "org.opencontainers.image.created": created },
});

const run = (args, input) => spawnSync(process.execPath, [script, ...args], { input, encoding: "utf8" });

test("returns the linux/amd64 manifest of an OCI index", () => {
  assert.equal(imageManifestDigest(index("application/vnd.oci.image.index.v1+json"), pushed), amd64);
});

test("returns the linux/amd64 manifest of a Docker manifest list", () => {
  assert.equal(
    imageManifestDigest(index("application/vnd.docker.distribution.manifest.list.v2+json"), pushed),
    amd64,
  );
});

test("returns the pushed digest when it is already an image manifest", () => {
  const manifest = { mediaType: "application/vnd.oci.image.manifest.v1+json", config: { digest: config } };
  assert.equal(imageManifestDigest(manifest, pushed), pushed);
});

test("rejects an index without a linux/amd64 manifest", () => {
  const raw = { mediaType: "application/vnd.oci.image.index.v1+json", manifests: [index("x").manifests[1]] };
  assert.throws(() => imageManifestDigest(raw, pushed), new RegExp(`no linux/amd64 manifest in ${pushed}`));
});

test("accepts a classic image store id, which is the manifest's config digest", () => {
  assert.doesNotThrow(() => assertSameImage({ config: { digest: config } }, amd64, config));
});

test("accepts a containerd image store id, which is the pushed image-manifest digest", () => {
  assert.doesNotThrow(() => assertSameImage({ config: { digest: config } }, amd64, amd64));
});

test("rejects a local image id that is neither the config nor the image-manifest digest", () => {
  assert.throws(() => assertSameImage({ config: { digest: config } }, amd64, attestation), /does not match/);
});

test("rejects the index digest as a local image id", () => {
  assert.throws(() => assertSameImage({ config: { digest: config } }, amd64, pushed), /does not match/);
});

test("rejects any id when the manifest has no config digest", () => {
  assert.throws(() => assertSameImage({}, amd64, config), /does not match/);
});

test("finds no referrer when there are none", () => {
  assert.equal(latestCycloneDxReferrer({ referrers: [] }), null);
  assert.equal(latestCycloneDxReferrer({}), null);
});

test("finds the only CycloneDX referrer", () => {
  assert.equal(latestCycloneDxReferrer({ referrers: [referrer(amd64, "2026-12-20T00:00:00Z")] }), amd64);
});

test("picks the newest CycloneDX referrer", () => {
  const discover = {
    referrers: [referrer(amd64, "2026-12-19T00:00:00Z"), referrer(attestation, "2026-12-20T00:00:00Z")],
  };
  assert.equal(latestCycloneDxReferrer(discover), attestation);
});

test("ignores referrers of another artifact type", () => {
  const discover = { referrers: [referrer(amd64, "2026-12-20T00:00:00Z", "application/spdx+json")] };
  assert.equal(latestCycloneDxReferrer(discover), null);
});

test("reads NODE_VERSION from the image config env", () => {
  assert.equal(nodeVersionFromEnv(["PATH=/usr/bin", "NODE_VERSION=26.15.0"]), "v26.15.0");
});

test("rejects an image config without NODE_VERSION", () => {
  assert.throws(() => nodeVersionFromEnv(["PATH=/usr/bin"]), /NODE_VERSION not set in image config/);
});

test("builds the cache key from a digest reference", () => {
  const ref = `asia-northeast1-docker.pkg.dev/corgi-8732c/corgi/backend@${amd64}`;
  assert.equal(sbomCacheKey(ref), `deployed-sbom-${"a".repeat(64)}`);
});

test("rejects a reference without a digest for the cache key", () => {
  assert.throws(() => sbomCacheKey("asia-northeast1-docker.pkg.dev/corgi-8732c/corgi/backend:latest"), /digest/);
});

test("CLI prints the newest referrer digest", () => {
  const result = run(["cyclonedx-referrer"], JSON.stringify({ referrers: [referrer(amd64, "2026-12-20T00:00:00Z")] }));
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), amd64);
});

test("CLI prints an empty line when there is no referrer", () => {
  const result = run(["cyclonedx-referrer"], JSON.stringify({ referrers: [] }));
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "\n");
});

test("CLI resolves the image manifest digest of an index", () => {
  const result = run(["image-manifest-digest", pushed], JSON.stringify(index("application/vnd.oci.image.index.v1+json")));
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), amd64);
});

test("CLI fails the local image check on a mismatch", () => {
  const result = run(["check-local-image", attestation, amd64], JSON.stringify({ config: { digest: config } }));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /does not match/);
});

test("CLI accepts a containerd image store id", () => {
  const result = run(["check-local-image", amd64, amd64], JSON.stringify({ config: { digest: config } }));
  assert.equal(result.status, 0);
});

test("CLI accepts a classic image store id", () => {
  const result = run(["check-local-image", config, amd64], JSON.stringify({ config: { digest: config } }));
  assert.equal(result.status, 0);
});

test("CLI fails when NODE_VERSION is missing", () => {
  const result = run(["node-version"], JSON.stringify(["PATH=/usr/bin"]));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /NODE_VERSION not set/);
});

test("CLI prints the cache key", () => {
  const result = run(["cache-key", `example/backend@${amd64}`], "");
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), `deployed-sbom-${"a".repeat(64)}`);
});

test("CLI rejects an unknown command", () => {
  const result = run(["nope"], "");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /usage/);
});
