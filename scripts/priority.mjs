// The order of the queue.  Each stage keeps the next one supplied: scouting finds books to
// survey, a survey finds chapters to transcribe.  At every sync the catalog counts what is ready
// and compares it with the targets in priority.yml; when a stage's supply is short, just enough
// jobs of the stage before it move ahead of transcription to fill the gap.
//
// The step decides first.  A book's rank (lib.mjs priorityOf: most wanted, then still cited,
// then votes) only orders the jobs within a step, except that a most-wanted
// book does not wait for chapters to run short to be surveyed.  Workers know nothing of this: they take the
// job with the highest number.
export const STEPS = {
  skill: 7000,          // skill lessons a person accepted: they change every later job
  report: 6000,         // corrections to published text and figures, and the reviews of them
  review: 5000,         // work already done, which only reviewers can finish
  "entry-partial": 4000, // the rest of the partly listed volumes, until the date in priority.yml
  "figures-small": 3000, // finished books with few figures (small_set in priority.yml)
  "figures-batch": 3000, // the day's one batch from a bigger set
  "survey-wanted": 2000, // the most-wanted books (curated.yml), however many chapters are ready
  "survey-short": 2000, // as many surveys as fill the gap in chapters
  "scout-short": 1000,  // as many scout batches as fill the gap in books
  entry: 0,
  survey: -2000,
  figures: -3000,
  scout: -4000,
};
const MAX_RANK = 999;

export const DEFAULTS = { books_to_survey: 10, chapters_to_transcribe: 30, small_set: 20, daily_batch: 20, warn_when_reviews_waiting: 10 };
// Books a scout batch of ten items is taken to add.
export const BOOKS_PER_BATCH = 5;

// The targets in priority.yml (parsed), with the default for any that is missing or unusable,
// the day until which partly listed volumes come first (null for never), and what is wrong with
// the file (scripts/validate.mjs refuses it then).
export function readTargets(file) {
  const errors = [];
  const targets = { ...DEFAULTS };
  const take = (obj, keys, where) => {
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
      errors.push(`priority.yml: ${where || "the file"} must list ${keys.join(" and ")}`);
      return;
    }
    for (const k of Object.keys(obj)) if (!keys.includes(k)) errors.push(`priority.yml: unknown setting "${where}${k}"`);
    for (const k of keys.filter((x) => x in DEFAULTS)) {
      const least = k === "daily_batch" ? 1 : 0;
      if (Number.isInteger(obj[k]) && obj[k] >= least) targets[k] = obj[k];
      else errors.push(`priority.yml: ${where}${k} must be a whole number, ${least} or more`);
    }
  };
  const { finish_partial_books_until: until = null, figures, ...rest } = file ?? {};
  const day = until instanceof Date ? until.toISOString().slice(0, 10) : until;
  const good = day === null || (/^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)));
  if (!good) errors.push("priority.yml: finish_partial_books_until must be a date, such as 2027-01-31");
  take(file ? rest : null, ["keep_ready", "warn_when_reviews_waiting"], "");
  take(file?.keep_ready ?? null, ["books_to_survey", "chapters_to_transcribe"], "keep_ready: ");
  if (figures !== undefined) take(figures, ["small_set", "daily_batch"], "figures: ");
  return { targets, finishUntil: good ? day : null, errors };
}

// The volumes whose remaining entries come before new surveys and scouting: the partly listed
// ones, until the day `until` begins (UTC).
export function toFinish(books, until, now = Date.now()) {
  return new Set(until && now < Date.parse(until) ? books.filter((b) => b.partial).map((b) => b.id) : []);
}

// The middle number of entries in the surveyed volumes: what one more survey is taken to add.
export function entriesPerSurvey(books) {
  const sizes = books.filter((b) => b.survey?.done && b.contents?.length).map((b) => b.contents.length).sort((a, b) => a - b);
  return sizes.length ? sizes[Math.floor(sizes.length / 2)] : 10;
}

// Figures would never be drawn behind all transcription, and nothing else would be if they simply
// came first, since workers always take the top job.  So a finished book with few figures moves
// up whole, and of the bigger sets one batch a day, the best-ranked book's, once no small set waits.
// A batch nobody has finished stays up, and no other joins it, unless a worker gave it back: a job
// no worker can do must not hold up all the others.
//   days: { today, taken, raised: { job_id: day }, givenBack }, from the job issues (sync-jobs.mjs):
//   the day, whether a batch was already moved up on it, when each open one was, and the ids of the
//   jobs given back.  Without it (a local
//   build of the site) no batch moves up.
// Sets `raised_on` on the batches moved up, and `figures.batch`, how many figures the job is for,
// on every job of a bigger set.  Returns the jobs moved up.
export function raiseFigures(jobs, { claims = {}, targets = DEFAULTS, days = null } = {}) {
  const sets = jobs.filter((j) => j.kind === "figures" && !j.reports);
  const status = (j) => claims[j.job_id]?.claim?.status;
  const small = sets.filter((j) => (j.figures?.count ?? 0) <= targets.small_set);
  const big = sets.filter((j) => !small.includes(j));
  for (const j of big) {
    j.figures.batch = Math.min(targets.daily_batch, j.figures.count - j.figures.settled);
    if (days?.raised[j.job_id]) j.raised_on = days.raised[j.job_id];
  }
  const waiting = [...small, ...big.filter((j) => j.raised_on)]
    .some((j) => status(j) !== "submitted" && !days?.givenBack?.has(j.job_id));
  if (days && !days.taken && !waiting) {
    const next = big.filter((j) => !j.raised_on && !status(j)).sort((a, b) => (b.rank || 0) - (a.rank || 0))[0];
    if (next) next.raised_on = days.today;
  }
  return { small: new Set(small), batches: new Set(big.filter((j) => j.raised_on)) };
}

// jobs: every job, each with its `rank`; claims: { job_id: { claim } }.
// proposed: how many books the open scout pull requests propose.  They count as supply: more
// scouting would not help while they wait for a person.
// finish: the ids of the volumes to finish first (toFinish).
// days: which batches of figures moved up when (raiseFigures).
// Sets each job's `step` and `priority`, and returns what is ready.
export function prioritize(jobs, { claims = {}, targets = DEFAULTS, perSurvey = 10, proposed = 0, finish = new Set(), days = null } = {}) {
  const claim = (j) => claims[j.job_id]?.claim || null;
  const open = (kind) => jobs.filter((j) => j.kind === kind && !claim(j)).length;
  const stock = { books: open("survey"), proposed, chapters: open("entry"), reviews: open("review") };
  // Work somebody already holds fills the gap first, so a claim does not make another job move up.
  const raise = (kind, gap, each) => new Set(jobs
    .filter((j) => j.kind === kind && !(kind === "scout" && claim(j)?.status === "submitted")) // its books are in `proposed`
    .sort((a, b) => !!claim(b) - !!claim(a) || (b.rank || 0) - (a.rank || 0))
    .slice(0, Math.max(0, Math.ceil(gap / each))));
  const surveys = raise("survey", targets.chapters_to_transcribe - stock.chapters, perSurvey);
  const scouts = raise("scout", targets.books_to_survey - stock.books - proposed, BOOKS_PER_BATCH);
  const figures = raiseFigures(jobs, { claims, targets, days });
  for (const j of jobs) {
    j.step = j.kind === "fix" || j.of_fix || j.reports ? "report"
      : figures.small.has(j) ? "figures-small"
      : figures.batches.has(j) ? "figures-batch"
      : j.kind === "survey" && j.most_wanted ? "survey-wanted"
      : surveys.has(j) ? "survey-short"
      : scouts.has(j) ? "scout-short"
      : j.kind === "entry" && finish.has(j.book_id) ? "entry-partial"
      : j.kind;
    if (!(j.step in STEPS)) throw new Error(`no place in the queue for a ${j.kind} job (${j.job_id})`);
    j.priority = STEPS[j.step] + Math.min(j.rank || 0, MAX_RANK);
  }
  return { stock, targets, raised: { surveys: surveys.size, scouts: scouts.size, figures: figures.small.size + figures.batches.size } };
}
