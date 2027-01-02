import { Linking } from "react-native";
import { alertFailed } from "./alertNotSaved";
import { translate } from "./i18n";
import { placeUrl } from "./links";

export const openLink = (url: string) => {
  Linking.openURL(url).catch(() => alertFailed(translate("link.openFailed")));
};

/** On the map, or the page it links to. */
export const openPlace = (place: string) => openLink(placeUrl(place));
