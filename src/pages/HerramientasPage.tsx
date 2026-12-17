import { useState } from "react";
import { ColorTools } from "@/components/tools/ColorTools";
import { Converter } from "@/components/tools/Converter";
import { ImageTools } from "@/components/tools/ImageTools";
import { ModelTools } from "@/components/tools/ModelTools";
import { RenameTool } from "@/components/tools/RenameTool";
import { RobuxCalc } from "@/components/tools/RobuxCalc";
import { Segmented } from "@/components/ui/Field";
import { t } from "@/lib/i18n";

type Tool = "convertir" | "modelos" | "imagenes" | "renombrar" | "robux" | "colores";

const TOOLS: { value: Tool; label: string }[] = [
  { value: "convertir", label: "Convertir" },
  { value: "modelos", label: "Modelos 3D" },
  { value: "imagenes", label: "Imágenes" },
  { value: "renombrar", label: "Renombrar" },
  { value: "robux", label: "Robux" },
  { value: "colores", label: "Colores" },
];

export function HerramientasPage() {
  const [tool, setTool] = useState<Tool>("convertir");
  return (
    <div className="flex max-w-3xl flex-col gap-4 p-6">
      <h2 className="text-lg font-semibold">{t("Herramientas")}</h2>
      <Segmented value={tool} options={TOOLS} onChange={setTool} />
      {tool === "convertir" && <Converter />}
      {tool === "modelos" && <ModelTools />}
      {tool === "imagenes" && <ImageTools />}
      {tool === "renombrar" && <RenameTool />}
      {tool === "robux" && <RobuxCalc />}
      {tool === "colores" && <ColorTools />}
    </div>
  );
}
