import * as Popover from "@radix-ui/react-popover";
import { Ban, Check, Plus, ShieldAlert, Swords } from "lucide-react";
import { useState } from "react";
import { getLaneLabel } from "../data/lanes";
import type { AppRoute, HeroRecord } from "../data/types";
import type { DraftInsertResult, DraftInsertTarget } from "../state/persistence";

interface AddToDraftPopoverProps {
  hero: HeroRecord;
  inDraft: boolean;
  onAdd: (
    heroId: number,
    target: DraftInsertTarget,
    preferredLane?: string,
  ) => DraftInsertResult;
  onNavigate: (route: AppRoute) => void;
  alwaysShowLabel?: boolean;
  buttonLabel?: string;
}

export function AddToDraftPopover({
  hero,
  inDraft,
  onAdd,
  onNavigate,
  alwaysShowLabel = false,
  buttonLabel,
}: AddToDraftPopoverProps) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<DraftInsertResult | null>(null);

  const handleSelect = (target: DraftInsertTarget) => {
    const result = onAdd(hero.id, target, hero.primary_lane);
    setFeedback(result);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setFeedback(null);
        }
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={
            inDraft
              ? `${hero.name} is already in draft`
              : `Add ${hero.name} to draft`
          }
          className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-lg border ${
            alwaysShowLabel ? "px-3" : "px-2"
          } text-xs font-semibold transition-colors ${
            inDraft
              ? "border-[#38BDF8]/60 bg-[#38BDF8]/15 text-[#38BDF8]"
              : "border-[#2A3650] bg-[#1B2438] text-[#F8FAFC] hover:border-[#38BDF8] hover:text-[#38BDF8]"
          }`}
        >
          {inDraft ? (
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span
            className={
              alwaysShowLabel ? "inline" : "hidden min-[480px]:inline"
            }
          >
            {inDraft ? "In Draft" : (buttonLabel ?? "Draft")}
          </span>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-56 rounded-xl border border-[#2A3650] bg-[#1B2438] p-2.5 text-[#F8FAFC] shadow-2xl"
        >
          <div className="mb-2 border-b border-[#2A3650] pb-1.5">
            <div className="truncate text-sm font-semibold">{hero.name}</div>
            <div className="text-xs text-[#94A3B8]">
              {hero.roles.join(" / ")} · {getLaneLabel(hero.primary_lane, true)}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => handleSelect("ally")}
              className="flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 text-left text-xs font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/20"
            >
              <Swords className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Blue Pick (Ally)</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelect("enemy")}
              className="flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-[#FB7185]/40 bg-[#FB7185]/10 px-3 text-left text-xs font-semibold text-[#FDA4AF] hover:bg-[#FB7185]/20"
            >
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Red Pick (Enemy)</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelect("ban")}
              className="flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-[#2A3650] bg-[#131A2A] px-3 text-left text-xs font-semibold text-[#F8FAFC] hover:border-[#FBBF24]/60 hover:text-[#FBBF24]"
            >
              <Ban className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Ban Hero</span>
            </button>
          </div>

          {feedback && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#2A3650] bg-[#131A2A] px-2.5 py-1.5 text-xs">
              <span
                className={
                  feedback.status === "added"
                    ? "font-medium text-[#34D399]"
                    : "font-medium text-[#FBBF24]"
                }
              >
                {feedback.message}
              </span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onNavigate("draft");
                }}
                className="inline-flex min-h-[44px] items-center px-1.5 font-semibold text-[#38BDF8] hover:underline shrink-0 whitespace-nowrap"
              >
                Open Draft →
              </button>
            </div>
          )}

          <Popover.Arrow className="fill-[#2A3650]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
