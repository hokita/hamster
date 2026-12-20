import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CYCLONEDX = "application/vnd.cyclonedx+json";
const CREATED = "org.opencontainers.image.created";
const MULTI_MANIFEST_TYPES = new Set([
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
]);
const DIGEST_REF = /@sha256:([0-9a-f]{64})$/;
const USAGE =
  "usage: deployed-sbom.mjs image-manifest-digest <digest> | check-local-image <local-id> <manifest-digest> | cyclonedx-referrer | node-version | cache-key <ref>";

export function imageManifestDigest(raw, digest) {
  if (!MULTI_MANIFEST_TYPES.has(raw.mediaType)) return digest;
  const entry = (raw.manifests ?? []).find(
    (manifest) => manifest.platform?.os === "linux" && manifest.platform?.architecture === "amd64",
  );
  if (!entry) throw new Error(`no linux/amd64 manifest in ${digest}`);
  return entry.digest;
}

export function assertSameImage(manifest, manifestDigest, localImageId) {
  const configDigest = manifest.config?.digest;
  if (localImageId !== configDigest && localImageId !== manifestDigest) {
    throw new Error(
      `local image ${localImageId} does not match the pushed manifest ${manifestDigest} or its config ${configDigest}`,
    );
  }
}

export function latestCycloneDxReferrer(discover) {
  const candidates = (discover.referrers ?? []).filter((referrer) => referrer.artifactType === CYCLONEDX);
  if (candidates.length === 0) return null;
  const created = (referrer) => referrer.annotations?.[CREATED] ?? "";
  return candidates.reduce((newest, referrer) => (created(referrer) > created(newest) ? referrer : newest)).digest;
}

export function nodeVersionFromEnv(env) {
  const entry = env.find((variable) => variable.startsWith("NODE_VERSION="));
  if (!entry) throw new Error("NODE_VERSION not set in image config");
  return `v${entry.slice("NODE_VERSION=".length)}`;
}

export function sbomCacheKey(imageRef) {
  const match = DIGEST_REF.exec(imageRef);
  if (!match) throw new Error(`image reference has no sha256 digest: ${imageRef}`);
  return `deployed-sbom-${match[1]}`;
}

function stdinJson() {
  return JSON.parse(readFileSync(0, "utf8"));
}

function result(command, arg, extra) {
  switch (command) {
    case "image-manifest-digest":
      return imageManifestDigest(stdinJson(), arg);
    case "check-local-image":
      assertSameImage(stdinJson(), extra, arg);
      return arg;
    case "cyclonedx-referrer":
      return latestCycloneDxReferrer(stdinJson()) ?? "";
    case "node-version":
      return nodeVersionFromEnv(stdinJson());
    case "cache-key":
      return sbomCacheKey(arg);
    default:
      throw new Error(USAGE);
  }
}

function main(command, arg, extra) {
  try {
    console.log(result(command, arg, extra));
    process.exit(0);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv[2], process.argv[3], process.argv[4]);
}
