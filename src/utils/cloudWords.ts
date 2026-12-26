import { CloudError, problemOf } from "../sync/cloud";

/** The bell says it once, when a shop starts in the cloud: on a new phone only this code helps when the password is forgotten. */
export const RECOVERY_NOTE = {
  type: "system" as const,
  title: "Make a recovery code",
  titleBn: "Yɛ recovery koodu",
  body: "It opens your account when the password is forgotten",
  bodyBn: "Ɛbue wo akawnt sɛ wo werɛ fi password no a",
  color: "bg-em-50 text-ink",
  badge: "bg-em-100 text-ink",
};
/** The `focus` that opens Settings right where the code is made. */
export const AT_RECOVERY = 1;

/** What stopped the cloud, in a few words. */
export function cloudWords(e: unknown, isBn: boolean): string {
  switch (problemOf(e)) {
    case "wrong":
      return isBn ? "Password no nyɛ" : "Wrong password";
    case "wait": {
      const minutes = Math.max(1, Math.ceil(((e as CloudError).seconds || 60) / 60));
      return isBn ? `Twɛn simma ${minutes}` : `Too many tries. Wait ${minutes} min.`;
    }
    case "none":
      return isBn ? "Cloud nni ha" : "No cloud at this address";
    case "server":
      return isBn ? "Antumi. San hwɛ bio." : "That did not work. Try again.";
    default:
      return isBn ? "Network nni hɔ. San hwɛ bio." : "No connection. Try again.";
  }
}
