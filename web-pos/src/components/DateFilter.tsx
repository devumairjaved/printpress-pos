import { Input, Tabs } from "./ui";
import { presetRange, type DateRange, type Preset } from "../lib/format";
import { useT } from "../lib/i18n";

export interface DateState {
  preset: Preset;
  range: DateRange;
}

export function initialDateState(preset: Preset = "month"): DateState {
  return { preset, range: preset === "custom" ? presetRange("month") : presetRange(preset) };
}

/** Weekly / Monthly / Yearly presets, plus custom from-to dates. */
export function DateFilter({ value, onChange, withCustom = true }: { value: DateState; onChange: (v: DateState) => void; withCustom?: boolean }) {
  const t = useT();
  const items: { value: Preset; label: string }[] = [
    { value: "week", label: t("Weekly") },
    { value: "month", label: t("Monthly") },
    { value: "year", label: t("Yearly") },
  ];
  if (withCustom) items.push({ value: "custom", label: t("Custom") });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Tabs<Preset>
        value={value.preset}
        items={items}
        onChange={(p) => onChange({ preset: p, range: p === "custom" ? value.range : presetRange(p) })}
      />
      {value.preset === "custom" && (
        <div className="flex items-center gap-2 text-sm">
          <Input type="date" className="w-40" value={value.range.from} onChange={(e) => onChange({ ...value, range: { ...value.range, from: e.target.value } })} />
          <span className="text-zinc-400">{t("to")}</span>
          <Input type="date" className="w-40" value={value.range.to} onChange={(e) => onChange({ ...value, range: { ...value.range, to: e.target.value } })} />
        </div>
      )}
    </div>
  );
}
