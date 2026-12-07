export function GroupFilter({
  groups,
  value,
  onChange,
}: {
  groups: readonly string[]
  value: string | null
  onChange: (group: string | null) => void
}) {
  return (
    <div className="chips" role="group" aria-label="Filtrar por grupo muscular">
      <button type="button" className={`chip ${value === null ? 'on' : ''}`} onClick={() => onChange(null)}>
        Todos
      </button>
      {groups.map((g) => (
        <button
          key={g}
          type="button"
          className={`chip ${value === g ? 'on' : ''}`}
          onClick={() => onChange(value === g ? null : g)}
        >
          {g}
        </button>
      ))}
    </div>
  )
}
