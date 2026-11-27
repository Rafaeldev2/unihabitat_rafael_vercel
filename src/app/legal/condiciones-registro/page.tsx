import type { Metadata } from "next";
import { CondicionesRegistroBody } from "./CondicionesRegistroBody";
import { CONDICIONES_REGISTRO_TITLE } from "@/lib/legal-textos";

export const metadata: Metadata = {
  title: `${CONDICIONES_REGISTRO_TITLE} — Unihabitat`,
  description:
    "Condiciones de registro y uso de la plataforma de UNIHABITAT SERVICIOS INMOBILIARIOS, S. L.",
};

export default function CondicionesRegistroPage() {
  return <CondicionesRegistroBody />;
}
