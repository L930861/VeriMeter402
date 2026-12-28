#!/usr/bin/env bash
# Read-only prerequisite check; never broadcasts transactions.
set -u
failed=0
for tool in git cargo rustc node npm; do
  if command -v "$tool" >/dev/null 2>&1; then
    printf 'OK %s\n' "$tool"
  else
    printf 'MISSING %s\n' "$tool"
    failed=1
  fi
done
if git ls-remote --exit-code https://github.com/tlsnotary/tlsn.git refs/tags/v0.1.0-alpha.14 >/dev/null 2>&1; then
  echo 'OK TLSNotary release reachable'
else
  echo 'BLOCKED TLSNotary release lookup'
  failed=1
fi
for package in @x402/core@2.28.0 @x402/evm@2.28.0; do
  if npm view "$package" version --fetch-retries=0 --fetch-timeout=5000 >/dev/null 2>&1; then
    printf 'OK %s reachable\n' "$package"
  else
    printf 'BLOCKED %s lookup\n' "$package"
    failed=1
  fi
done
exit "$failed"
