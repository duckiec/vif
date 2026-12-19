import { defaultTimeZone, localeCookieName, messages, resolveLocale } from "@vif/i18n";
import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

export default getRequestConfig(async () => {
  const store = await cookies();
  const locale = resolveLocale(store.get(localeCookieName)?.value);

  return {
    locale,
    messages: messages[locale],
    timeZone: defaultTimeZone,
  };
});
