import { useLayoutEffect, useMemo, useRef } from "react";
import {
  BarChart2, Landmark, Truck, MessageSquare,
  Store, ShieldAlert, UserCheck, Settings, X, LucideIcon,
  Sliders, Target, UtensilsCrossed, Scissors, Sprout,
  Box, Calculator, Clock, LockKeyhole, MapPin
} from "lucide-react";
import { useApp, businessKindOf } from "../context/AppContext";
import { useBack, useStop } from "../context/Trail";
import { calculateRestockAdvisory } from "../utils/erpCalculations";
import { getSession } from "../utils/auth";
import { mayOpen } from "../utils/rights";
import { shopsFor } from "../utils/shops";

export interface MobileServiceItem {
  id: string;
  icon: LucideIcon;
  label: string;
  labelBn: string;
  badge?: number;
  action?: () => void;
}

interface MobileMoreSheetProps {
  isOpen: boolean;
  onClose: () => void;
  setScreen: (screen: string) => void;
  lang: "en" | "bn";
}

export default function MobileMoreSheet({
  isOpen,
  onClose,
  setScreen,
  lang,
}: MobileMoreSheetProps) {
  const { tNum, settings, products, sales, user, lock } = useApp();
  // Restock Advisory keeps its badge now that it has left the home screen
  const urgentCount = useMemo(
    () => calculateRestockAdvisory({ products, sales }).filter(a => a.tier === "urgent").length,
    [products, sales]
  );
  // One slot follows the business type: artisans get Jobs, farmers get Farm
  const kind = businessKindOf(settings.businessType);
  const isBn = lang === "bn";

  // The 15 features that are not on the home screen
  const moreServices: MobileServiceItem[] = [
    {
      id: "advisory",
      icon: Box,
      label: "Restock Advisory",
      labelBn: isBn ? "Afotu / Advisory" : "Restock Advisory",
      badge: urgentCount > 0 ? urgentCount : undefined,
    },
    {
      id: "priceshock",
      icon: Calculator,
      label: "Price Advisory",
      labelBn: isBn ? "Tɔn Boɔ Afotu" : "Price Advisory",
    },
    {
      id: "stockvelocity",
      icon: Clock,
      label: "Stock Movement Rates",
      labelBn: isBn ? "Nnoɔma Kɔ Ntɛm" : "Stock Movement Rates",
    },
    {
      id: "volumesimulator",
      icon: Sliders,
      label: "Volume Predictor",
      labelBn: isBn ? "Dodow Nhwehwɛmu" : "Volume Predictor",
    },
    {
      id: "targetprofit",
      icon: Target,
      label: "Performance Comparison",
      labelBn: isBn ? "Dwumadie Ntoto" : "Performance Comparison",
    },
    {
      id: "analytics",
      icon: BarChart2,
      label: "Business Analytics",
      labelBn: isBn ? "Nhwehwɛmu (Analytics)" : "Business Analytics",
    },
    {
      id: "tax",
      icon: Landmark,
      label: "Tax & VAT",
      labelBn: isBn ? "GRA Tax & VAT" : "Tax & VAT",
    },
    {
      id: "delivery",
      icon: Truck,
      label: "Delivery Hub",
      labelBn: isBn ? "Kɔmafoɔ Hub" : "Delivery Hub",
    },
    {
      id: "marketing",
      icon: MessageSquare,
      label: "Marketing",
      labelBn: isBn ? "Dawubɔ (Marketing)" : "Marketing",
    },
    {
      id: "fintech",
      icon: Landmark,
      label: "Banking & Loans",
      labelBn: isBn ? "Sikakorabea & Bosea" : "Banking & Loans",
    },
    {
      id: "reselling",
      icon: Store,
      label: "Reselling",
      labelBn: isBn ? "Tɔ Na Tɔn" : "Reselling",
    },
    {
      id: "alerts",
      icon: ShieldAlert,
      label: "Business Alerts",
      labelBn: isBn ? "Kɔkɔbɔ (Alerts)" : "Business Alerts",
    },
    {
      id: "employees",
      icon: UserCheck,
      label: "Employees",
      labelBn: isBn ? "Adwumayɛfoɔ (Staff)" : "Employees",
    },
    kind === "artisan"
      ? { id: "jobs", icon: Scissors, label: "Job Orders", labelBn: isBn ? "Adwuma" : "Job Orders" }
      : kind === "farm"
        ? { id: "farm", icon: Sprout, label: "Farm", labelBn: isBn ? "Afuo" : "Farm" }
        : { id: "restaurant", icon: UtensilsCrossed, label: "Restaurant", labelBn: isBn ? "Adidibea" : "Restaurant" },
    {
      id: "settings",
      icon: Settings,
      label: "Settings",
      labelBn: isBn ? "Nhyehyɛeɛ (Settings)" : "Settings",
    },
  ].filter(item => mayOpen(item.id, user?.rights || []));
  // Only for an owner with more than one
  if (user?.id === "owner" && shopsFor(getSession()).length > 1) moreServices.push({ id: "shops", icon: MapPin, label: "Shops", labelBn: "Dukan ahodoɔ" });
  // Staff sign in by name: the phone is handed over from here
  if (settings.staffLogin) moreServices.push({ id: "lock", icon: LockKeyhole, label: "Switch user", labelBn: "Sesa onipa", action: lock });

  // On a short phone the list scrolls: "back" opens it again where the page was picked
  const { kept } = useStop();
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!isOpen || !list.current || !("more.scroll" in kept)) return;
    list.current.scrollTop = kept["more.scroll"] as number;
    delete kept["more.scroll"];
  }, [isOpen, kept]);

  useBack(isOpen ? 1 : 0, onClose);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/45 backdrop-blur-2xs pb-[calc(4rem+env(safe-area-inset-bottom,0px))]">
      <button
        type="button"
        className="flex-1 w-full cursor-default"
        aria-label="Close"
        onClick={onClose}
      />
      <div ref={list} className="bg-white rounded-t-[28px] p-5 max-h-[calc(85vh-5rem)] overflow-y-auto space-y-3 shadow-2xl border-t border-nv-200 animate-in slide-in-from-bottom duration-200">
        {/* Header with pill handle and circular close button */}
        <div className="relative flex items-center justify-center pt-0.5 pb-2">
          <div className="w-12 h-1 bg-nv-200 rounded-full" />
          <button
            type="button"
            onClick={onClose}
            className="absolute right-0 top-0 w-8 h-8 rounded-full bg-nv-100 flex items-center justify-center text-ink active:bg-nv-200 hover:bg-nv-150 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X size={17} />
          </button>
        </div>

        {/* Direct Services Grid: 4 rows x 3 columns */}
        <div className="grid grid-cols-3 gap-y-4 gap-x-2 pt-1 pb-2">
          {moreServices.map(item => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                if (item.action) return item.action();
                kept["more.scroll"] = list.current?.scrollTop ?? 0;
                setScreen(item.id);
                // Closes it over the page now showing; the page left keeps it open for "back"
                onClose();
              }}
              className="relative flex flex-col items-center justify-center gap-2 py-2 px-1 rounded-2xl active:bg-nv-100/60 active:scale-95 transition-all group cursor-pointer"
            >
              <div className="relative w-10 h-10 flex items-center justify-center text-ink group-hover:text-em-700 transition-colors">
                <item.icon size={26} strokeWidth={1.6} />
                {item.badge ? (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-em-600 text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
                    {tNum(item.badge)}
                  </span>
                ) : null}
              </div>
              <span className="text-[11px] font-medium text-ink text-center leading-tight">
                {isBn ? item.labelBn : item.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
