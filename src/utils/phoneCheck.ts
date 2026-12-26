import { toast } from "../components/Toast";
import { isPhoneNumber } from "./auth";

/** May this number be saved? Says so when it cannot be called. `optional`: nothing typed is fine too. */
export function phoneFits(phone: string, isBn: boolean, optional = false): boolean {
  if (isPhoneNumber(phone) || (optional && !phone.trim())) return true;
  toast({ type: "warning", lead: phone.trim() || undefined, title: isBn ? "nyɛ fon nɔma" : "is not a phone number" });
  return false;
}
