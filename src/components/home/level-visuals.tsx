import { PASSPORT_LEVELS, PASSPORT_SCALE_MAX, passportLevel } from '@/lib/english-tutor/passport-view';

/** The step the example learner stands on. */
const HERE = 'B1';
const STEP_HEIGHTS = ['h-[24%]', 'h-[37%]', 'h-[50%]', 'h-[63%]', 'h-[76%]', 'h-[89%]'] as const;

/**
 * Homepage 0.9, "Hero picture": six steps from A1 to C2, the China site's hero until its photo is supplied.
 * One picture for assistive technology, described by `label`.
 */
export function LevelSteps({ label, here }: { label: string; here: string }) {
  const at = PASSPORT_LEVELS.indexOf(HERE);
  return (
    <div
      role="img"
      aria-label={label}
      data-testid="home-level-steps"
      className="flex aspect-square w-full max-w-[400px] items-end gap-2 rounded-xl bg-gradient-to-b from-radio-bg-top to-radio-bg-bottom p-6"
    >
      {PASSPORT_LEVELS.map((level, i) => (
        <div key={level} aria-hidden className={`relative flex-1 ${STEP_HEIGHTS[i]}`}>
          {i === at ? (
            <span className="absolute bottom-full right-0 mb-2 whitespace-nowrap rounded-full bg-white px-3 py-1 text-xs font-semibold text-workspace-text">
              {here}
            </span>
          ) : null}
          <div
            className={`flex h-full items-start justify-center rounded-md pt-3 text-sm font-semibold ${
              i === at ? 'bg-primary text-white' : i < at ? 'bg-white/30 text-white' : 'bg-white/10 text-radio-secondary'
            }`}
          >
            {level}
          </div>
        </div>
      ))}
    </div>
  );
}

const SAMPLE_OVERALL = 2.86;
const SAMPLE_SKILLS = [
  { id: 'writing', score: 2.64 },
  { id: 'speaking', score: 2.31 },
  { id: 'grammar', score: 3.52 },
  { id: 'vocabulary', score: 3.05 },
] as const;
const SAMPLE_DAYS = [2.38, 2.41, 2.4, 2.47, 2.55, 2.51, 2.58, 2.66, 2.61, 2.57, 2.65, 2.72, 2.78, 2.81, 2.86];

export interface SamplePassportText {
  title: string;
  sample: string;
  overall: string;
  level: (level: string) => string;
  skill: (id: string) => string;
}

/** Homepage 0.9, "Progress": an example of the Ability passport, marked as an example, in the app's own words. */
export function SamplePassport({ text }: { text: SamplePassportText }) {
  // The line's own range, so 15 days of small steps can be seen; it is an illustration, with no axis.
  const [low, high] = [2.3, 2.95];
  const points = SAMPLE_DAYS.map(
    (score, i) => `${(i / (SAMPLE_DAYS.length - 1)) * 300},${60 - ((score - low) / (high - low)) * 60}`
  ).join(' ');

  return (
    <div
      data-testid="home-sample-passport"
      className="flex w-full flex-col gap-4 rounded-xl border border-workspace-border bg-white p-5 md:w-[400px]"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-base font-semibold">{text.title}</span>
        <span className="rounded-full border border-workspace-border px-2 py-0.5 text-xs text-workspace-secondary">
          {text.sample}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-workspace-secondary">{text.overall}</span>
        <span className="flex items-center gap-2">
          <SampleLevel text={text.level(passportLevel(SAMPLE_OVERALL) ?? '')} />
          <span className="text-2xl font-semibold tabular-nums">{SAMPLE_OVERALL.toFixed(2)}</span>
        </span>
      </div>
      <svg viewBox="-4 -4 308 68" className="h-auto w-full text-primary" aria-hidden>
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <ul className="flex flex-col gap-3">
        {SAMPLE_SKILLS.map(({ id, score }) => (
          <li key={id} className="flex items-center gap-3 text-sm">
            <span className="w-20 shrink-0">{text.skill(id)}</span>
            <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-workspace-border">
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${(score / PASSPORT_SCALE_MAX) * 100}%` }}
              />
            </span>
            <SampleLevel text={text.level(passportLevel(score) ?? '')} />
            <span className="w-9 text-right tabular-nums">{score.toFixed(2)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SampleLevel({ text }: { text: string }) {
  return <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-white">{text}</span>;
}
