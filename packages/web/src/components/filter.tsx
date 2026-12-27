export const Filter = ({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) => (
  <label className="btn max-w-full gap-1 !px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
    <span className="whitespace-nowrap">{label}:</span>
    <select value={value} onChange={(e) => onChange(e.target.value)} className="min-h-[34px] min-w-0 bg-transparent font-medium outline-none">{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
  </label>
);
