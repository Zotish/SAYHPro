import { Banana, Wheat, createLucideIcon, type LucideIcon } from "lucide-react";

/** Drawn for the app in the icon set's own line, for the crops it has no picture of. */
const Maize = createLucideIcon("Maize", [
  ["path", { d: "M12 2.5c2.6 0 3.8 3.4 3.8 7.2S14.6 18 12 18s-3.8-4.5-3.8-8.3S9.4 2.5 12 2.5z", key: "0" }],
  ["path", { d: "M12 2.5V18M8.5 7.5h7M8.2 11h7.6M9 14.5h6", key: "1" }],
  ["path", { d: "M12 21.5c-4.2 0-7-3-7-8.5 1.7.4 3.1 1.5 4.1 3M12 21.5c4.2 0 7-3 7-8.5-1.7.4-3.1 1.5-4.1 3", key: "2" }],
]);
const Cassava = createLucideIcon("Cassava", [
  ["path", { d: "M15 6.5c2.8 2.3 2.6 6-.2 9.3C12.4 18.7 8.5 21 5 21c.2-3.3 1.3-6.3 3.2-9.2C10.3 8.5 12.6 6 15 6.5z", key: "0" }],
  ["path", { d: "M15 6.5c.2-1.8 1.3-3 3.5-3.5M15 6.5c1.5-.6 3-.5 4.5.6M11 11.5l2 1M8.8 15l1.8 1", key: "1" }],
]);
const Yam = createLucideIcon("Yam", [
  ["path", { d: "M8.5 5.5c3.2-1.8 7.3-.3 8.7 3.4 1.5 4 .8 9.2-2.4 11.2-3 1.8-7.2.2-8.3-3.6C5.3 12.3 5.3 7.3 8.5 5.5z", key: "0" }],
  ["path", { d: "M11.5 4.8V2.5M9.5 10l1.6.5M13.4 13.5l1.7.3M9.6 16l1.4.5", key: "1" }],
]);
const Tomato = createLucideIcon("Tomato", [
  ["circle", { cx: "12", cy: "13.5", r: "7.5", key: "0" }],
  ["path", { d: "M12 6V3M12 6c-1.4 1.9-3 2.3-4.7 1.9M12 6c1.4 1.9 3 2.3 4.7 1.9M12 6v3.2", key: "1" }],
]);
const Pepper = createLucideIcon("Pepper", [
  ["path", { d: "M15.5 7c2 3.5.8 8.3-2.7 11-2.6 2-6 2.8-8.8 2.5 3.3-1.2 4.9-3.7 5.3-6.7C9.8 9.8 11.7 6.4 15.5 7z", key: "0" }],
  ["path", { d: "M15.5 7c.2-1.9 1.2-3.2 3.2-3.8M12.6 7.6c1 1.3 2.7 1.7 4.2 1.3", key: "1" }],
]);
const Cocoa = createLucideIcon("Cocoa", [
  ["ellipse", { cx: "12", cy: "13", rx: "5.6", ry: "8.3", key: "0" }],
  ["path", { d: "M12 4.7v16.6M9.3 5.8c-1.2 4.5-1.2 10 0 14.4M14.7 5.8c1.2 4.5 1.2 10 0 14.4M12 4.7c0-1.2.6-2 1.8-2.5", key: "1" }],
]);
const Groundnut = createLucideIcon("Groundnut", [
  ["path", { d: "M9.5 3c3.2 0 5 2 5 4.7 0 1.7.4 2.7 1.7 3.6 1.7 1.2 2.8 2.8 2.8 5a4.9 4.9 0 0 1-9.7 1c-.3-1.8-.8-2.9-2-4.1C5.7 11.7 5 10.1 5 8.2 5 5.1 6.7 3 9.5 3z", key: "0" }],
  ["path", { d: "M9 7.5h.01M11.5 9.8h.01M9 11h.01M13.5 14.5h.01M15.5 17h.01M12.8 18h.01", key: "1" }],
]);
const Onion = createLucideIcon("Onion", [
  ["path", { d: "M12 4.5c.2 3.2 7.5 4.6 7.5 9.9 0 3.9-3.4 5.6-7.5 5.6s-7.5-1.7-7.5-5.6c0-5.3 7.3-6.7 7.5-9.9z", key: "0" }],
  ["path", { d: "M12 4.5V2M12 8c-2.3 2-3.4 4.2-3.4 6.8 0 2 1.1 3.9 3.4 5.2M12 8c2.3 2 3.4 4.2 3.4 6.8 0 2-1.1 3.9-3.4 5.2", key: "1" }],
]);

/** The crops most farms here grow, in the order they are offered. */
const CROPS: Array<{ id: string; label: string; icon: LucideIcon }> = [
  { id: "Maize", label: "Maize", icon: Maize },
  { id: "Cassava", label: "Cassava", icon: Cassava },
  { id: "Yam", label: "Yam", icon: Yam },
  { id: "Tomato", label: "Tomato", icon: Tomato },
  { id: "Pepper", label: "Pepper", icon: Pepper },
  { id: "Plantain", label: "Plantain", icon: Banana },
  { id: "Rice", label: "Rice", icon: Wheat },
  { id: "Cocoa", label: "Cocoa", icon: Cocoa },
  { id: "Groundnut", label: "Groundnut", icon: Groundnut },
  { id: "Onion", label: "Onion", icon: Onion },
];

export default CROPS;
