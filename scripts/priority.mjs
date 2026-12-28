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
  skill: 6000,          // skill lessons a person accepted: they change every later job
  report: 5000,         // corrections to published text and figures, and the reviews of them
  review: 4000,         // work already done, which only reviewers can finish
  "entry-partial": 3000, // the rest of the partly listed volumes, until the date in priority.yml
  "survey-wanted": 2000, // the most-wanted books (curated.yml), however many chapters are ready
  "survey-short": 2000, // as many surveys as fill the gap in chapters
  "scout-short": 1000,  // as many scout batches as fill the gap in books
  entry: 0,
  survey: -2000,
  figures: -3000,
  scout: -4000,
};
const MAX_RANK = 999;

export const DEFAULTS = { books_to_survey: 10, chapters_to_transcribe: 30, warn_when_reviews_waiting: 10 };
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
      if (Number.isInteger(obj[k]) && obj[k] >= 0) targets[k] = obj[k];
      else errors.push(`priority.yml: ${where}${k} must be a whole number, 0 or more`);
    }
  };
  const { finish_partial_books_until: until = null, ...rest } = file ?? {};
  const day = until instanceof Date ? until.toISOString().slice(0, 10) : until;
  const good = day === null || (/^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)));
  if (!good) errors.push("priority.yml: finish_partial_books_until must be a date, such as 2027-01-31");
  take(file ? rest : null, ["keep_ready", "warn_when_reviews_waiting"], "");
  take(file?.keep_ready ?? null, ["books_to_survey", "chapters_to_transcribe"], "keep_ready: ");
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

// jobs: every job, each with its `rank`; claims: { job_id: { claim } }.
// proposed: how many books the open scout pull requests propose.  They count as supply: more
// scouting would not help while they wait for a person.
// finish: the ids of the volumes to finish first (toFinish).
// Sets each job's `step` and `priority`, and returns what is ready.
export function prioritize(jobs, { claims = {}, targets = DEFAULTS, perSurvey = 10, proposed = 0, finish = new Set() } = {}) {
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
  for (const j of jobs) {
    j.step = j.kind === "fix" || j.of_fix || j.reports ? "report"
      : j.kind === "survey" && j.most_wanted ? "survey-wanted"
      : surveys.has(j) ? "survey-short"
      : scouts.has(j) ? "scout-short"
      : j.kind === "entry" && finish.has(j.book_id) ? "entry-partial"
      : j.kind;
    if (!(j.step in STEPS)) throw new Error(`no place in the queue for a ${j.kind} job (${j.job_id})`);
    j.priority = STEPS[j.step] + Math.min(j.rank || 0, MAX_RANK);
  }
  return { stock, targets, raised: { surveys: surveys.size, scouts: scouts.size } };
}
