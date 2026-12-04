/** The numbers at the top of a page. A tile with an `onClick` is a button (it jumps to that number's list). */
export default function Summary({ items }: { items: ([string, string] | [string, string, () => void])[] }) {
  return (
    <dl className="summary">
      {items.map(([label, value, onClick]) => onClick ? (
        <div key={label} className="tap"><button type="button" onClick={onClick}><dd>{value}</dd><dt>{label}</dt></button></div>
      ) : (
        <div key={label}><dd>{value}</dd><dt>{label}</dt></div>
      ))}
    </dl>
  );
}
