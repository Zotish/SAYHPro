import { ArrowLeft } from "lucide-react";
import PerformancePanel from "../components/PerformancePanel";

interface TargetProfitProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

/** Feature 7: compare an equal past period and get a costed plan to improve by N%. */
export default function TargetProfit({ lang, setScreen, onBack }: TargetProfitProps) {
  const isBn = lang === "bn";
  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      <div className="hidden lg:flex items-center gap-3">
        <button
          onClick={() => (onBack ? onBack() : setScreen("dashboard"))}
          className="w-9 h-9 rounded-full bg-nv-100 hover:bg-nv-200 flex items-center justify-center text-ink cursor-pointer flex-shrink-0"
          aria-label={isBn ? "San Kɔ Akyi" : "Go back"}
        >
          <ArrowLeft size={18} />
        </button>
        <h1 className="font-display font-bold text-base text-ink">{isBn ? "Dwumadie Ntoto" : "Performance Comparison"}</h1>
      </div>
      <PerformancePanel lang={lang} />
    </div>
  );
}
