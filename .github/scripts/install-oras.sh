#!/bin/bash
set -euo pipefail

ORAS_VERSION=1.4.0
ORAS_SHA256=d8e1dce2fd8ce996f1d901845b688eb0cf505a6082897606f053825bb47935d1
ARCHIVE="oras_${ORAS_VERSION}_linux_amd64.tar.gz"
DEST="$RUNNER_TEMP/oras-bin"

mkdir -p "$DEST"
curl -fsSL -o "$RUNNER_TEMP/$ARCHIVE" "https://github.com/oras-project/oras/releases/download/v${ORAS_VERSION}/$ARCHIVE"
echo "$ORAS_SHA256  $RUNNER_TEMP/$ARCHIVE" | sha256sum -c -
tar -xzf "$RUNNER_TEMP/$ARCHIVE" -C "$DEST" oras
echo "$DEST" >>"$GITHUB_PATH"
"$DEST/oras" version
