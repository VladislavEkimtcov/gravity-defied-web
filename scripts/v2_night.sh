#!/bin/zsh
# Rainbow Road track builder v2, the whole night (docs/neural-track-builder.md §11): bots on the CPU,
# training on the GPU, then the final comparison with v1. Everything is saved as it goes: if this is
# interrupted (closed terminal, crash, reboot), run it again and it carries on.
#
#   nohup scripts/v2_night.sh 08:00 > /dev/null 2>&1 &       (08:00 = done by about then)
#   tail -f runs/track_builder_v2/night.log                  (what it is doing)
#   echo 50 > runs/track_builder_v2/load                     (quieter: half the load, at once; 100 = full)
#   kill $(cat runs/track_builder_v2/night.pid)              (stop)
cd "$(dirname "$0")/.." || exit 1
D=${V2_DIR:-runs/track_builder_v2}   # V2_DIR, V2_FAST and FINAL_N are for dry runs
UNTIL=${1:-08:00}
THREADS=${THREADS:-6}
mkdir -p $D
if [[ -f $D/night.pid ]] && kill -0 "$(cat $D/night.pid)" 2>/dev/null; then echo "already running"; exit 1; fi
echo $$ > $D/night.pid
exec >> $D/night.log 2>&1
rm -f $D/stop $D/pause
caffeinate -i -s -w $$ &

# The bots, restarted if they fall over.
(while [[ ! -f $D/stop ]]; do
  nice -n 10 node scripts/label_riders.ts --dir $D --threads $THREADS >> $D/riders.log 2>&1
  [[ -f $D/stop ]] || { echo "[night] bots stopped, restarting"; sleep 10; }
done) &
BOTS=$!
# Work runs in the background with a wait, so a kill of this script takes effect at once.
run() { "$@" & wait $!; }
trap 'pkill -P $BOTS; kill $BOTS; pkill -P $$; rm -f $D/night.pid; exit 1' INT TERM

for try in 1 2 3 4 5 6 7 8; do
  run ml/.venv/bin/python ml/track_builder_v2.py night --until $UNTIL --mins ${PRETRAIN:-75} --drop ${DROP:-0.1} && break
  echo "[night] GPU part stopped (try $try), restarting"
  sleep 30
done

# The final comparison has the CPU to itself.
touch $D/stop
wait $BOTS
if [[ -f $D/winner.json && ! -f $D/final_seed2.json ]]; then
  W=$(python3 -c "import json; print(json.load(open('$D/winner.json'))['weights'])")
  OLD=server/bots/weights/road_critic.bin NEW=$D/critics/final/road_critic.bin V1=server/bots/weights/track_builder.bin
  # Seed 1 is the runbook's 150 chunks; seed 2 is 150 the night never looked at either.
  for seed in 1 2; do
    [[ -f $D/final_seed$seed.json ]] || run node scripts/eval_track_builder.ts --mode served --n ${FINAL_N:-150} --jobs 4 --threads 7 --seed $seed \
      --weights $V1 --critic $OLD --weights $V1 --critic $NEW --weights $W --critic $NEW --json $D/final_seed$seed.json > $D/final_seed$seed.log
    grep -E 'bridges|first round|road served|minus' $D/final_seed$seed.log
  done
  # Speed as on the server: one chunk at a time.
  run node scripts/eval_track_builder.ts --mode served --n 30 --weights $W --critic $NEW > $D/final_speed.log
  grep bridges $D/final_speed.log
fi
echo "[night] all done $(date)"
rm -f $D/night.pid
