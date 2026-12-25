import { CloudError, problemOf } from "../sync/cloud";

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
