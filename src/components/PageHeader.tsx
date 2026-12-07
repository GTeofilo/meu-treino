import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

export function PageHeader({
  title,
  back,
  actions,
}: {
  title: ReactNode
  /** true → history back; string → that route. */
  back?: boolean | string
  actions?: ReactNode
}) {
  const navigate = useNavigate()
  return (
    <header className="page-header">
      {back && (
        <button
          type="button"
          className="icon-btn"
          aria-label="Voltar"
          onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
        >
          ‹
        </button>
      )}
      <h1>{title}</h1>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  )
}
