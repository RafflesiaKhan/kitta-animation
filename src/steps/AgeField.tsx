import { AGE_GROUPS, type AgeGroup } from '../../shared/age';
export function AgeField({
  value,
  onChange,
  busy,
}: {
  value: AgeGroup;
  onChange: (age: AgeGroup) => void;
  busy: boolean;
}) {
  return (
    <label className="field">
      <span>Age group</span>
      <select
        aria-label="Age group"
        value={value}
        disabled={busy}
        onChange={(event) => onChange(event.target.value as AgeGroup)}
      >
        {Object.entries(AGE_GROUPS).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
