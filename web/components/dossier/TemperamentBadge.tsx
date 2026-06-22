import { TEMPERAMENT, temperamentOf } from "@/lib/temperament";

/** Coloured chip naming a hotspot's temperament (chronic / flare / emerging / dormant). */
export default function TemperamentBadge({ value }: { value: string | null | undefined }) {
  const style = TEMPERAMENT[temperamentOf(value)];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{
        color: style.hex,
        backgroundColor: `${style.hex}1f`,
        border: `1px solid ${style.hex}4d`,
      }}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: style.hex }} />
      {style.label}
    </span>
  );
}
