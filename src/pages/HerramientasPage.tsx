import { t } from "@/lib/i18n";
import { Converter } from "@/components/tools/Converter";

export function HerramientasPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-4 p-6">
      <h2 className="text-lg font-semibold">{t("Herramientas")}</h2>
      <Converter />
    </div>
  );
}
