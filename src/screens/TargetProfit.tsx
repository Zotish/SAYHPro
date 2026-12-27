import PerformancePanel from "../components/PerformancePanel";
import PlainPage from "../components/PlainPage";

interface TargetProfitProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

/** Feature 7: compare an equal past period and get a costed plan to improve by N%. */
export default function TargetProfit({ lang }: TargetProfitProps) {
  return (
    <PlainPage>
      <PerformancePanel lang={lang} periodInBar />
    </PlainPage>
  );
}
