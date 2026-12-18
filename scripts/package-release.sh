#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
version=${1:?release version required}
output=${2:?output directory required}
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?$ ]]
[[ $(uname -sm) == 'Linux x86_64' ]]
mkdir -p "$output"
output=$(cd "$output" && pwd)
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
runtime="$stage/strli-agent"
mkdir -p "$runtime/bin" "$runtime/node_modules/@lydell"
cp -a bundle strli LICENSE "$runtime/"
cp -a node_modules/@lydell/node-pty node_modules/@lydell/node-pty-linux-x64 "$runtime/node_modules/@lydell/"
notes_file="docs/releases/v${version%%-*}.md"
if [[ ! -f "$notes_file" ]]; then notes_file="docs/releases/v0.6.0.md"; fi
cp "$notes_file" "$runtime/README.zh-CN.md"
ln -s ../strli/launcher.mjs "$runtime/bin/strli"
node --input-type=module - "$runtime" "$version" "$(git rev-parse HEAD)" <<'JS'
import { writeFileSync } from 'node:fs';
const [dir, version, checkout_commit] = process.argv.slice(2);
writeFileSync(dir + '/package.json', JSON.stringify({name:'@strlios/agent', version, type:'module', license:'Apache-2.0'}) + '\n');
writeFileSync(dir + '/strli/build-info.json', JSON.stringify({version, checkout_commit}, null, 2) + '\n');
JS
test "$("$runtime/bin/strli" --version)" = "$version"
asset="strli-agent-${version}-linux-x64.tar.gz"
tar -czf "$output/$asset" -C "$stage" strli-agent
(cd "$output" && sha256sum "$asset" > SHA256SUMS)
