import type { AccessLevel } from "@/lib/permissions";

const STYLES: Record<AccessLevel, [string, string]> = {
  owner: ["Owner", "bg-blue-50 text-brand ring-blue-200"],
  editor: ["Can edit", "bg-emerald-50 text-emerald-700 ring-emerald-200"],
  viewer: ["View only", "bg-amber-50 text-amber-800 ring-amber-200"],
  none: ["No access", "bg-gray-50 text-gray-600 ring-gray-200"],
};

export function RoleBadge({ access }: { access: AccessLevel }) {
  const [label, cls] = STYLES[access];
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}>
      {label}
    </span>
  );
}
