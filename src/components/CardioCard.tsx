import { INTENSITY_HELP, cardioMinutes, type CardioPlan } from '../programs'

export function CardioCard({ plan, compact }: { plan: CardioPlan; compact?: boolean }) {
  return (
    <div className="cardio-card">
      <div className="cardio-head">
        <span className="cardio-icon" aria-hidden>
          ♥
        </span>
        <span className="card-body">
          <span className="row-title">Aeróbico · {cardioMinutes(plan)}</span>
          <span className="muted small">
            {plan.intensity} · depois da musculação · {plan.frequency.toLowerCase()}
          </span>
        </span>
      </div>
      {!compact && (
        <>
          <p className="small">{plan.modality}.</p>
          <p className="small muted">{INTENSITY_HELP[plan.intensity]}</p>
          {plan.protocol && <p className="small">{plan.protocol}.</p>}
          <p className="small ok-text">{plan.weekly}</p>
        </>
      )}
    </div>
  )
}
