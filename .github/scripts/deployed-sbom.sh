#!/bin/bash
set -euo pipefail

TRIVY_IMAGE=aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb
CYCLONEDX=application/vnd.cyclonedx+json
SBOM_FILE=sbom.cdx.json
HELPER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/deployed-sbom.mjs"

usage() {
  echo "usage: deployed-sbom.sh attach <repository> <pushed-digest> <local-image> <workdir>" >&2
  echo "       deployed-sbom.sh fetch <image-ref> <workdir>" >&2
  echo "       deployed-sbom.sh generate <image-ref> <workdir>" >&2
  echo "       deployed-sbom.sh scan <workdir>" >&2
  exit 2
}

absolute_dir() {
  mkdir -p "$1"
  (cd "$1" && pwd)
}

generate() {
  local image=$1 workdir
  workdir=$(absolute_dir "$2")
  docker run --rm \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "$workdir:/out" \
    "$TRIVY_IMAGE" image --quiet --image-src docker --format cyclonedx --output "/out/$SBOM_FILE" "$image"
}

attach() {
  local repository=$1 pushed=$2 local_image=$3 workdir digest local_id
  workdir=$(absolute_dir "$4")
  digest=$(docker buildx imagetools inspect "$repository@$pushed" --raw | node "$HELPER" image-manifest-digest "$pushed")
  local_id=$(docker image inspect --format '{{.Id}}' "$local_image")
  docker buildx imagetools inspect "$repository@$digest" --raw | node "$HELPER" check-local-image "$local_id" "$digest" >/dev/null
  generate "$local_image" "$workdir"
  (cd "$workdir" && oras attach --artifact-type "$CYCLONEDX" "$repository@$digest" "$SBOM_FILE:$CYCLONEDX")
  echo "attached $SBOM_FILE to $repository@$digest"
}

fetch() {
  local image=$1 workdir discover referrer
  workdir=$(absolute_dir "$2")
  if ! discover=$(oras discover --format json --artifact-type "$CYCLONEDX" "$image"); then
    echo "::warning title=SBOM lookup failed::oras discover failed for $image; using the fallback" >&2
    echo "found=false"
    return 0
  fi
  referrer=$(node "$HELPER" cyclonedx-referrer <<<"$discover")
  if [ -z "$referrer" ]; then
    echo "found=false"
    return 0
  fi
  oras pull --output "$workdir" "${image%@*}@$referrer" >&2
  test -s "$workdir/$SBOM_FILE"
  echo "found=true"
}

scan() {
  local workdir
  workdir=$(absolute_dir "$1")
  docker run --rm -v "$workdir:/sbom:ro" "$TRIVY_IMAGE" sbom --scanners vuln --severity HIGH,CRITICAL --exit-code 1 "/sbom/$SBOM_FILE"
}

command=${1:-}
shift || true
case "$command" in
  attach) [ $# -eq 4 ] || usage; attach "$@" ;;
  fetch) [ $# -eq 2 ] || usage; fetch "$@" ;;
  generate) [ $# -eq 2 ] || usage; generate "$@" ;;
  scan) [ $# -eq 1 ] || usage; scan "$@" ;;
  *) usage ;;
esac
