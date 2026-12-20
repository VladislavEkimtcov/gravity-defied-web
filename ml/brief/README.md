# Teacher briefs for the chat kids

Each `batch_NN.md` is a self-contained request: instructions, the kid profiles, real forum lines
as voice samples, and 60 race-lobby situations. `batch_NN.json` is the same situations in
machine form; the importer needs it to rebuild each line's context, so **never regenerate a
batch after you have sent it** (`gen_brief.py` refuses unless `--force`).

## Running a batch

1. Paste the whole `batch_NN.md` into the chatbot as one message.
2. It answers with one `jsonl` code block. If it stops early, reply `continue`.
3. Save the answer(s) as they are, under a folder per chatbot:
   `ml/gen_out/<chatbot>/batch_NN.txt` (a `continue` part can go in the same file or in
   `batch_NNb.txt`). Extra text around the code block is fine.
4. `ml/.venv/bin/python ml/import_gen.py` reports what it kept, what it dropped and why, and the
   coverage per batch.

Running the same batch through both chatbots is fine and gives two takes on every situation.
Each batch yields roughly 120–180 lines; ~10 batches per chatbot is a good first round (about
3–4k lines), all 20 better.

If a chatbot refuses or sanitises the `mat: on` situations, keep the answer anyway: the clean
lines are still usable, and swearing is off by default in the game.

## After importing

```sh
ml/.venv/bin/python ml/build_sft.py            # teacher + synthetic + forum voice -> data/sft_*.jsonl
ml/.venv/bin/python ml/train.py --name v2      # LoRA + persona vectors on the GPU (overnight)
```

More batches: `ml/.venv/bin/python ml/gen_brief.py --first 21 --batches 10`.
