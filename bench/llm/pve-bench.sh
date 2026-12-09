#!/bin/sh
# Phase 2 local AI test, run on the BudgetBudie server itself. It is temporary: nothing is added to
# the app and BudgetBudie's data is never read. Each model gets at most 3 GB of memory, so the app
# and database keep theirs.
#
#   cd /opt/budgetbudie && sh bench/llm/pve-bench.sh          # download models (~9 GB) and test them
#   cd /opt/budgetbudie && sh bench/llm/pve-bench.sh clean    # remove the models and image afterwards
#
# Results: bench/llm/results/<model>.json and bench/llm/results/<model>.log
set -eu
cd "$(dirname "$0")"

IMAGE=ghcr.io/ggml-org/llama.cpp:server-b13043
NODE=node:22-alpine3.24
VOL=bb-llm-models
NET=bb-llm-net
NAME=bb-llm-bench
MEM=${BENCH_MEMORY:-3g}
MODELS="${BENCH_MODELS:-
unsloth/Qwen3-4B-Instruct-2507-GGUF/Qwen3-4B-Instruct-2507-Q4_K_M.gguf
unsloth/Qwen3.5-4B-GGUF/Qwen3.5-4B-Q4_K_M.gguf
ggml-org/gemma-3-4b-it-GGUF/gemma-3-4b-it-Q4_K_M.gguf
unsloth/Qwen3.5-2B-GGUF/Qwen3.5-2B-Q4_K_M.gguf
}"

if [ "${1:-}" = clean ]; then
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  docker volume rm "$VOL" >/dev/null 2>&1 || true
  docker rmi "$IMAGE" >/dev/null 2>&1 || true
  echo "Removed the test models, image and network."
  exit 0
fi

docker volume create "$VOL" >/dev/null
docker network create "$NET" >/dev/null 2>&1 || true
docker pull -q "$IMAGE" >/dev/null
docker image inspect "$NODE" >/dev/null 2>&1 || docker pull -q "$NODE" >/dev/null

echo "Downloading models (skips any already there)..."
for m in $MODELS; do
  repo=$(dirname "$m"); file=$(basename "$m")
  docker run --rm -v "$VOL":/models alpine:3.22 sh -c \
    "[ -s /models/$file ] || { wget -q -O /models/$file.part https://huggingface.co/$repo/resolve/main/$file && mv /models/$file.part /models/$file; }"
  echo "  $file"
done

mkdir -p results
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT

for m in $MODELS; do
  file=$(basename "$m"); label=$(echo "$file" | sed 's/-Q4_K_M.gguf//' | tr 'A-Z' 'a-z')
  echo
  echo "=== $label ==="
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker run -d --name "$NAME" --network "$NET" --memory "$MEM" --memory-swap "$MEM" -v "$VOL":/models "$IMAGE" \
    -m "/models/$file" --host 0.0.0.0 --port 8080 -c 4096 -t "$(nproc)" -np 1 >/dev/null
  ready=no
  for _ in $(seq 1 120); do
    if docker run --rm --network "$NET" "$NODE" node -e \
      "fetch('http://$NAME:8080/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" >/dev/null 2>&1; then
      ready=yes; break
    fi
    sleep 2
  done
  if [ "$ready" != yes ]; then
    echo "  did not start:"; docker logs --tail 15 "$NAME"; continue
  fi
  docker stats --no-stream --format "  memory after loading: {{.MemUsage}}" "$NAME"
  docker run --rm --network "$NET" -v "$PWD":/bench "$NODE" \
    node /bench/run.mjs --url "http://$NAME:8080" --label "$label" ${BENCH_ARGS:-} | tee "results/$label.log" | grep -E "^(✓|✗|SUMMARY)" || true
  docker stats --no-stream --format "  memory at the end: {{.MemUsage}}" "$NAME" | tee -a "results/$label.log"
done

echo
echo "Done. Results are in $(pwd)/results. Remove the models with: sh bench/llm/pve-bench.sh clean"
