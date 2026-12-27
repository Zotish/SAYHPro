import { useEffect, useState } from "react";
import { watchDisplay, type OnDisplay } from "../utils/customerDisplay";

/** What the customer sees while they are served: each item, and what it all comes to. */
export default function CustomerDisplay() {
  const [now, setNow] = useState<OnDisplay | null>(null);
  useEffect(() => watchDisplay(setNow), []);
  const lines = now?.lines || [];
  const isBn = now?.lang === "bn";
  return (
    <div className="h-dvh bg-white text-ink flex flex-col px-[5vw] py-[4vh]">
      <h1 className="text-[2.4vmax] font-medium truncate">{now?.shop || "HAID"}</h1>
      {now?.done ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-[1.5vh]">
          <p className="text-[4vmax] leading-tight font-medium">{isBn ? "Medaase" : "Thank you"}</p>
          <p className="num text-[2.4vmax] text-ink/55">
            {now.done.paid ? `${isBn ? "Wɔatua" : "Paid"} ${now.done.paid}` : `${isBn ? "Ne nyinaa" : "Total"} ${now.total}`}
            {now.done.change ? ` · ${isBn ? "Nsesaeɛ" : "Change"} ${now.done.change}` : ""}
          </p>
        </div>
      ) : lines.length ? (
        <>
          {/* The last ones put in are the ones being looked at */}
          <ul className="flex-1 min-h-0 mt-[3vh] overflow-hidden flex flex-col justify-end">
            {lines.slice(-8).map((l, i) => (
              <li key={i} className="flex items-baseline justify-between gap-[3vw] py-[1.2vh] border-b border-nv-100 text-[2vmax] leading-tight">
                <span className="min-w-0 truncate">{l.name}</span>
                <span className="num flex-shrink-0">
                  <span className="text-ink/55">{l.qty}</span> <span className="inline-block min-w-[9vw] text-right">{l.amount}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-end justify-between gap-[3vw] pt-[3vh]">
            <span className="num text-[2vmax] text-ink/55">{now?.saved ? `${isBn ? "Wɔate so" : "You save"} ${now.saved}` : ""}</span>
            <span className="text-right">
              <span className="block text-[2vmax] text-ink/55">{isBn ? "Ne nyinaa" : "Total"}</span>
              <span className="num block text-[5vmax] leading-none font-medium">{now?.total}</span>
            </span>
          </div>
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center text-[4vmax] font-medium">{isBn ? "Akwaaba" : "Welcome"}</div>
      )}
    </div>
  );
}
