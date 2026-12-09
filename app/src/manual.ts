// Opens the user manual PDF in the app's language: a resource chosen by a language qualifier.
// The two PDFs are bundled with the app (assets/manual/), like the images.
import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { Language, t } from "./i18n";

const MANUALS: Record<Language, number> = {
  en: require("../assets/manual/manual_en.pdf"),
  fr: require("../assets/manual/manual_fr.pdf"),
};

export async function openManual(language: Language) {
  // downloadAsync copies the bundled file to the phone's storage (in Expo Go it comes
  // from the dev server) and gives us its local path in localUri.
  const asset = Asset.fromModule(MANUALS[language]);
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error(t("manual.failed"));

  // preview() asks the system to open the file: on Android an "open with" intent
  // (ACTION_VIEW) to the phone's PDF reader, on iOS Quick Look.
  const file = new File(asset.localUri);
  const options = { mimeType: "application/pdf", title: t("settings.manual") };
  if (!(await file.canPreview(options))) throw new Error(t("manual.noViewer"));
  await file.preview(options);
}
