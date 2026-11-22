import { Crown, Shield } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function ClientBadge({ badge, className }: { badge: "vip" | "cop"; className?: string }) {
  const Icon = badge === "vip" ? Crown : Shield;
  return (
    <Badge
      className={cn(
        "gap-1 shrink-0 text-white",
        badge === "vip" ? "bg-amber-500 hover:bg-amber-500" : "bg-blue-600 hover:bg-blue-600",
        className,
      )}
      title={badge === "cop" ? "Cliente COP: identificação sem benefícios adicionais" : "Cliente VIP"}
    >
      <Icon className="h-3 w-3" />
      {badge.toUpperCase()}
    </Badge>
  );
}
