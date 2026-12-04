// Makes the README's two promo videos and their short GIF teasers, from the full recordings.
// The full videos go to docs/images/<name>.mp4, smaller than the recordings; each teaser is a few
// moments of its video, cross-faded, as docs/images/<name>.gif.
//
// Needs ffmpeg. From the repo root:
//   node scripts/readme-videos/teasers.mjs "<path to Revelio promo.mp4>" "<path to Revelio promo - Check by hand.mp4>"
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../docs/images");
const FADE = 0.4;

// [start, end] in seconds of the full video.
const videos = [
  {
    name: "revelio-promo",
    // Its camera moves change every pixel: fewer frames and colours keep the GIF near 7 MB.
    fps: 10,
    colors: 96,
    moments: [
      [12, 21.5], // the agent writes Flows, then Revelio tracks the mapping live
      [64.5, 73.5], // each Step, then a Part and where it lives in the code
      [104.5, 107.5], // the end card
    ],
  },
  {
    name: "revelio-check-by-hand",
    fps: 12,
    colors: 128,
    moments: [
      [62, 65.5], // the bug, in the app
      [70, 78], // the QA Step marked Failed with a note
      [84, 88], // Revelio writes the prompt for the agent
      [93.5, 97], // the prompt, in Codex
    ],
  },
];

const ffmpeg = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });

const recordings = process.argv.slice(2);
if (recordings.length !== videos.length) {
  console.error("Give the two recordings: the promo, then Check by hand.");
  process.exit(1);
}

videos.forEach(({ name, fps, colors, moments }, v) => {
  const source = recordings[v];

  ffmpeg(["-i", source, "-c:v", "libx264", "-crf", "26", "-preset", "slow", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", path.join(out, `${name}.mp4`)]);

  const inputs = moments.flatMap(([start, end]) => ["-ss", String(start), "-t", String(end - start), "-i", source]);
  const filters = [];
  let last = "[0:v]";
  let offset = 0;
  moments.slice(1).forEach(([start, end], i) => {
    const [s0, e0] = moments[i];
    offset += e0 - s0 - FADE;
    const label = `[x${i}]`;
    filters.push(`${last}[${i + 1}:v]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(2)}${label}`);
    last = label;
  });
  filters.push(`${last}fps=${fps},scale=860:-1:flags=lanczos,split[a][b]`,
    `[a]palettegen=max_colors=${colors}:stats_mode=diff[p]`,
    "[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle");
  ffmpeg([...inputs, "-filter_complex", filters.join(";"), "-an", "-loop", "0", path.join(out, `${name}.gif`)]);
  console.log(`${name}: docs/images/${name}.mp4 and .gif`);
});
