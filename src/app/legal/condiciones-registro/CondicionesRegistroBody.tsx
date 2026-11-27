import { LegalDocument } from "@/components/LegalDocument";
import { CONDICIONES_REGISTRO_BLOCKS } from "@/lib/legal-textos";

export function CondicionesRegistroBody() {
  return (
    <div>
      <LegalDocument blocks={CONDICIONES_REGISTRO_BLOCKS} />
    </div>
  );
}
