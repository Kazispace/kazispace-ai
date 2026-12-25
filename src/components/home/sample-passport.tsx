import { PASSPORT_SCALE_MAX, levelOfScore } from '@/lib/english-tutor/passport-view';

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
  levelNote: string;
  skill: (id: string) => string;
}

/** Homepage 0.9, "Progress": an example of the Ability passport, marked as an example, in the app's own words. */
export function SamplePassport({ text }: { text: SamplePassportText }) {
  // The passport's own fixed 0 to 6 scale, so progress looks as steep here as it does in the app.
  const points = SAMPLE_DAYS.map(
    (score, i) => `${16 + (i / (SAMPLE_DAYS.length - 1)) * 284},${90 - (score / PASSPORT_SCALE_MAX) * 84}`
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
          <SampleLevel text={text.level(levelOfScore(SAMPLE_OVERALL) ?? '')} />
          <span className="text-2xl font-semibold tabular-nums">{SAMPLE_OVERALL.toFixed(2)}</span>
          <span className="text-sm font-semibold tabular-nums text-exam-score-good">
            ▲ +{(SAMPLE_OVERALL - SAMPLE_DAYS[0]).toFixed(2)}
          </span>
        </span>
      </div>
      <p className="text-xs text-workspace-secondary">{text.levelNote}</p>
      <svg viewBox="0 0 304 96" className="h-auto w-full text-primary" aria-hidden>
        {[0, 3, 6].map((tick) => {
          const y = 90 - (tick / PASSPORT_SCALE_MAX) * 84;
          return (
            <g key={tick}>
              <text x={0} y={y + 3} className="fill-workspace-muted text-[9px]">
                {tick}
              </text>
              <line x1={16} x2={300} y1={y} y2={y} className="stroke-workspace-border" strokeWidth={1} />
            </g>
          );
        })}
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
            <SampleLevel text={text.level(levelOfScore(score) ?? '')} />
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
