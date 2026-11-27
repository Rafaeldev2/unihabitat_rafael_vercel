/** Textos legales de registro y de acceso a información reservada.
 *  Transcripción fiel del documento entregado por UniHabitat (27 nov 2026).
 *  No reescribir el clausulado.
 */

export type LegalPart = string | { bold: string };

export type LegalBlock =
  | { type: "h1"; text: string }
  | { type: "h2"; text: string }
  | { type: "h3"; text: string }
  | { type: "p"; parts: LegalPart[] }
  | { type: "ul"; items: LegalPart[][] };

export const CONDICIONES_REGISTRO_TITLE =
  "Condiciones de registro y uso de la plataforma";

export const CONDICIONES_REGISTRO_CHECKBOX =
  "He leído y acepto las Condiciones de registro y uso de la plataforma de UNIHABITAT. Comprendo que el registro no me confiere derecho a adquirir ningún activo y que el acceso a la información reservada de cada oportunidad requerirá aceptar su Compromiso de confidencialidad, no elusión y honorarios.";

export const CONDICIONES_REGISTRO_BUTTON = "Aceptar las condiciones y crear cuenta";

export const COMPROMISO_TITLE =
  "Compromiso de confidencialidad, no elusión y honorarios";

export const COMPROMISO_BUTTON = "Aceptar el compromiso y acceder a la información";

export const COMPROMISO_IDENTIFICADOR_FALLBACK = "[IDENTIFICADOR]";

export const COMPROMISO_PLACEHOLDERS = {
  identificador: "[IDENTIFICADOR DE LA OPORTUNIDAD]",
  modalidad: "[NPL / CDR / SUBASTA / COMPRAVENTA / OTRA]",
  activo: "[IDENTIFICACIÓN DISPONIBLE EN ESTA FASE]",
  intervinientes: "[TITULAR / VENDEDOR / ACREEDOR / SERVICER / OTROS]",
  usuario: "[NOMBRE O DENOMINACIÓN SOCIAL]",
  entidad: "[DENOMINACIÓN SOCIAL Y NIF]",
} as const;

export function compromisoCheckboxLabel(identificador: string): string {
  const id = identificador.trim() || COMPROMISO_IDENTIFICADOR_FALLBACK;
  return `He identificado la oportunidad ${id} y revisado su modalidad y tarifa. Acepto este Compromiso de confidencialidad, no elusión y honorarios, que se aplica a la información reservada que reciba por la plataforma o por cualquier otro medio (correo electrónico, llamada, WhatsApp u otros). Entiendo que la información se facilita exclusivamente para evaluar esta oportunidad, que durante veinticuatro meses no eludiré a UNIHABITAT y que, si yo o un tercero al que presente, asesore, financie o canalice la oportunidad completamos la adquisición, seré responsable frente a UNIHABITAT del pago de los honorarios pactados, más el IVA aplicable.`;
}

export function partText(part: LegalPart): string {
  return typeof part === "string" ? part : part.bold;
}

export function blocksToPlainText(blocks: LegalBlock[]): string {
  const lines: string[] = [];
  for (const block of blocks) {
    if (block.type === "h1" || block.type === "h2" || block.type === "h3") {
      lines.push(block.text);
      lines.push("");
    } else if (block.type === "p") {
      lines.push(block.parts.map(partText).join(""));
      lines.push("");
    } else {
      for (const item of block.items) {
        lines.push("• " + item.map(partText).join(""));
      }
      lines.push("");
    }
  }
  return lines.join("\n").trim();
}

export const CONDICIONES_REGISTRO_BLOCKS: LegalBlock[] = [
  { type: "p", parts: [{ bold: "DOCUMENTO 1" }] },
  { type: "h1", text: "Condiciones de registro y uso de la plataforma" },
  { type: "p", parts: [{ bold: "UNIHABITAT SERVICIOS INMOBILIARIOS, S. L." }, ", con NIF ", { bold: "B05602743" }, ", domicilio en calle Edgar Neville, 30, Bajo A, 28020 Madrid, y correo electrónico soporte@unihabitat.com, en adelante, «", { bold: "UNIHABITAT" }, "», ofrece a usuarios profesionales registrados, en adelante, el «", { bold: "Usuario" }, "», acceso a una zona privada de consulta de oportunidades inmobiliarias y operaciones relacionadas. UNIHABITAT y el Usuario se denominan conjuntamente las «", { bold: "Partes" }, "»."] },
  { type: "p", parts: ["La creación de la cuenta y el uso de la plataforma se rigen por estas condiciones. La aceptación se realiza electrónicamente, sin necesidad de firma manuscrita de UNIHABITAT."] },
  { type: "h2", text: "1. Aceptación y cuenta" },
  { type: "p", parts: ["1.1. El Usuario acepta estas condiciones mediante una acción afirmativa, expresa y no premarcada durante el registro. UNIHABITAT conservará la versión aceptada, la fecha y hora, el identificador de la cuenta y la constancia de dicha acción, y enviará al Usuario confirmación de la aceptación a su correo electrónico registrado."] },
  { type: "p", parts: ["1.2. La cuenta deberá identificar a su titular, que podrá ser una persona física o jurídica. Si una persona física se registra para actuar por cuenta de una sociedad, deberá identificarla en la plataforma y declarar que tiene facultades suficientes para aceptar estas condiciones en su nombre. Cuando se identifique una sociedad como titular, esta será el Usuario y el obligado contractual."] },
  { type: "p", parts: ["1.3. El Usuario manifiesta que accede a la plataforma en el ámbito de una actividad profesional o empresarial, propia o de la entidad identificada en la cuenta. Esta declaración no elimina los derechos irrenunciables que pudieran corresponderle si, atendiendo a la realidad de su actuación, tuviera la condición de consumidor."] },
  { type: "p", parts: ["1.4. La cuenta es personal. No se compartirán credenciales ni se permitirá el acceso a personas no autorizadas. El Usuario podrá facilitar información reservada solo a las personas autorizadas en el Compromiso de cada oportunidad, bajo las condiciones allí previstas."] },
  { type: "h2", text: "2. Fichas y modalidades de oportunidad" },
  { type: "p", parts: ["2.1. Las fichas podrán referirse, entre otras, a estas modalidades, que la ficha identificará en cada caso:"] },
  { type: "ul", items: [
    [{ bold: "NPL o compra de crédito:" }, " posible adquisición de un crédito, incluido el impagado. Comprar el crédito no supone, por sí mismo, adquirir el inmueble dado en garantía."],
    [{ bold: "CDR o cesión de remate:" }, " posible cesión de remate o del derecho correspondiente, cuando legalmente sea posible y se formalice conforme a las exigencias aplicables."],
    [{ bold: "Subasta:" }, " posible participación en una subasta. El acceso a la plataforma no garantiza la adjudicación."],
    [{ bold: "Compraventa u otra adquisición inmobiliaria:" }, " posible adquisición del inmueble, activo o derecho identificado en la ficha, con sujeción a la documentación y condiciones de la operación."],
  ]},
  { type: "p", parts: ["2.2. Las fichas tienen finalidad informativa y de evaluación. No constituyen por sí mismas una oferta vinculante, reserva, adjudicación, encargo de intermediación ni garantía de que la oportunidad siga disponible, de que pueda completarse la operación o de que se obtenga la posesión del inmueble. La operación de adquisición, si se realiza, se formalizará en el contrato correspondiente."] },
  { type: "p", parts: ["2.3. El Usuario deberá verificar por su cuenta la documentación y las circunstancias decisivas de cada oportunidad (titularidad, cargas, situación procesal y posesoria, entre otras) antes de formular una oferta o asumir obligaciones. UNIHABITAT no garantiza que la información recibida de terceros esté completa o actualizada, sin perjuicio de las responsabilidades que legalmente no puedan excluirse."] },
  { type: "h2", text: "3. Acceso a información reservada" },
  { type: "p", parts: ["3.1. El acceso a la información reservada de cada oportunidad exige aceptar previamente, mediante casilla propia no premarcada, el Compromiso de confidencialidad, no elusión y honorarios de esa oportunidad (el «", { bold: "Compromiso" }, "», Documento 2). Sin esa aceptación no se abrirá la información."] },
  { type: "p", parts: ["3.2. UNIHABITAT no facilitará información reservada de una oportunidad por correo electrónico, llamada, videollamada, WhatsApp u otra aplicación de mensajería, reunión ni ningún otro medio sin que el Usuario haya aceptado antes el Compromiso de esa oportunidad en la plataforma o por escrito. Si, pese a ello, se facilitara información reservada sin aceptación previa, el Compromiso de esa oportunidad, en la versión mostrada en su ficha, se aplicará al Usuario desde que reciba la información, salvo que la rechace por escrito de inmediato. UNIHABITAT podrá conservar esas comunicaciones como prueba."] },
  { type: "p", parts: ["3.3. Estas condiciones no establecen por sí mismas cuota de acceso, comisión ni honorarios. Los honorarios, en su caso, son los previstos en el Compromiso de cada oportunidad."] },
  { type: "h2", text: "4. Uso de la plataforma y seguridad" },
  { type: "p", parts: ["4.1. El Usuario utilizará la plataforma exclusivamente para valorar oportunidades de su interés o de las personas por cuya cuenta esté autorizado a actuar."] },
  { type: "p", parts: ["4.2. Quedan prohibidas la extracción masiva de datos, el uso de mecanismos automatizados no autorizados para recopilar fichas o documentación, la suplantación de identidad, la alteración de las medidas de seguridad y la publicación externa de información reservada."] },
  { type: "p", parts: ["4.3. El Usuario comunicará sin demora indebida a soporte@unihabitat.com cualquier uso no autorizado de su cuenta del que tenga conocimiento."] },
  { type: "h2", text: "5. Confidencialidad" },
  { type: "p", parts: ["5.1. La existencia de la cuenta y los datos de una ficha que sean públicamente accesibles no se convierten en confidenciales por figurar en la plataforma."] },
  { type: "p", parts: ["5.2. La información reservada de cada oportunidad, sea cual sea el medio por el que se facilite, se rige por el Compromiso correspondiente, que prevalecerá sobre estas condiciones en lo relativo a esa información, a los contactos con intervinientes y a los honorarios."] },
  { type: "h2", text: "6. Datos personales" },
  { type: "p", parts: ["6.1. UNIHABITAT tratará los datos necesarios para crear y administrar la cuenta, gestionar accesos y mantener la seguridad de la plataforma. Antes del registro facilitará la información de privacidad correspondiente. La aceptación de estas condiciones no supone por sí misma el consentimiento para recibir publicidad."] },
  { type: "p", parts: ["6.2. Las Partes cumplirán el Reglamento (UE) 2016/679 y la Ley Orgánica 3/2018, de 5 de diciembre."] },
  { type: "h2", text: "7. Suspensión, baja y comunicaciones" },
  { type: "p", parts: ["7.1. UNIHABITAT podrá suspender preventivamente el acceso por motivos de seguridad o por indicios razonables de incumplimiento grave, informando al Usuario cuando las circunstancias lo permitan, y podrá cancelar la cuenta por incumplimiento grave, uso fraudulento o riesgos acreditados para la seguridad."] },
  { type: "p", parts: ["7.2. El Usuario podrá solicitar la baja escribiendo a soporte@unihabitat.com. La baja o la cancelación no extinguen las obligaciones ya asumidas en los Compromisos aceptados."] },
  { type: "p", parts: ["7.3. Las comunicaciones sobre la cuenta y estas condiciones se enviarán a la dirección electrónica registrada por el Usuario, que deberá mantener actualizada."] },
  { type: "h2", text: "8. Modificación de las condiciones" },
  { type: "p", parts: ["UNIHABITAT podrá modificar estas condiciones para accesos futuros, comunicándolo al Usuario por un medio adecuado y solicitando nueva aceptación expresa cuando el cambio afecte sustancialmente a sus obligaciones. Las modificaciones no alterarán los Compromisos ya aceptados."] },
  { type: "h2", text: "9. Ley aplicable y jurisdicción" },
  { type: "p", parts: ["Estas condiciones se rigen por el derecho común español, en la medida en que la elección sea válida y sin perjuicio de las normas imperativas que correspondan. Las controversias se someterán a los juzgados y tribunales competentes conforme a la ley."] },
];

const COMPROMISO_BLOCKS_BASE: LegalBlock[] = [
  { type: "p", parts: [{ bold: "DOCUMENTO 2" }] },
  { type: "h1", text: "Compromiso de confidencialidad, no elusión y honorarios" },
  { type: "h3", text: "Oportunidad inmobiliaria identificada" },
  { type: "p", parts: [{ bold: "UNIHABITAT SERVICIOS INMOBILIARIOS, S. L." }, ", con NIF ", { bold: "B05602743" }, ", domicilio en calle Edgar Neville, 30, Bajo A, 28020 Madrid, y correo electrónico soporte@unihabitat.com, en adelante, «", { bold: "UNIHABITAT" }, "», facilita al usuario identificado en la plataforma, en adelante, el «", { bold: "Usuario" }, "», información reservada relativa a la oportunidad que se identifica a continuación. UNIHABITAT y el Usuario se denominan conjuntamente las «", { bold: "Partes" }, "»."] },
  { type: "ul", items: [
    [{ bold: "Identificador o denominación:" }, " [IDENTIFICADOR DE LA OPORTUNIDAD]."],
    [{ bold: "Modalidad indicada en la ficha:" }, " [NPL / CDR / SUBASTA / COMPRAVENTA / OTRA]."],
    [{ bold: "Activo, crédito o cartera:" }, " [IDENTIFICACIÓN DISPONIBLE EN ESTA FASE]."],
    [{ bold: "Intervinientes identificados, si se muestran:" }, " [TITULAR / VENDEDOR / ACREEDOR / SERVICER / OTROS]."],
    [{ bold: "Usuario que acepta:" }, " [NOMBRE O DENOMINACIÓN SOCIAL]."],
    [{ bold: "Entidad por cuya cuenta actúa, si procede:" }, " [DENOMINACIÓN SOCIAL Y NIF]."],
  ]},
  { type: "p", parts: ["El Usuario acepta este compromiso expresamente ", { bold: "antes de acceder a la información reservada" }, "."] },
  { type: "h2", text: "1. Objeto y finalidad" },
  { type: "p", parts: ["1.1. UNIHABITAT facilita al Usuario el acceso a información relativa a la oportunidad identificada para que pueda evaluarla y, en su caso, presentarla a un tercero interesado y canalizar las comunicaciones relativas a ella. El uso de la información queda limitado a esa oportunidad."] },
  { type: "p", parts: ["1.2. La modalidad indicada describe el objeto de la oportunidad:"] },
  { type: "ul", items: [
    [{ bold: "NPL:" }, " adquisición de un crédito, no del inmueble dado en garantía por el mero hecho de adquirir el crédito."],
    [{ bold: "CDR:" }, " eventual cesión de remate, cuando sea legalmente posible y se formalice conforme a los requisitos aplicables."],
    [{ bold: "Subasta:" }, " posible participación en una subasta, sin garantía de adjudicación."],
    [{ bold: "Compraventa:" }, " eventual adquisición del inmueble o derecho identificado, sujeta a las condiciones de la operación."],
  ]},
  { type: "p", parts: ["El acceso no garantiza que la operación pueda completarse, que el activo siga disponible, que se adjudique o que se entregue la posesión."] },
  { type: "p", parts: ["1.3. Este compromiso regula la confidencialidad, la no elusión y los honorarios correspondientes a la oportunidad identificada. No crea exclusividad general ni obliga a ninguna de las Partes a completar la operación."] },
  { type: "p", parts: ["1.4. El Usuario deberá verificar por su cuenta la documentación y las circunstancias decisivas de la oportunidad antes de formular una oferta o asumir obligaciones. UNIHABITAT no garantiza que la documentación recibida de terceros esté completa o actualizada, sin perjuicio de las responsabilidades que legalmente no puedan excluirse."] },
  { type: "h2", text: "2. Información Confidencial" },
  { type: "p", parts: ["2.1. Es «", { bold: "Información Confidencial" }, "» la información no pública facilitada para esta oportunidad por UNIHABITAT, sus representantes, empleados o colaboradores, o por cuenta de terceros, ", { bold: "por cualquier medio o canal" }, " (plataforma, correo electrónico, llamada telefónica, videollamada, WhatsApp u otra aplicación de mensajería, reunión o conversación) y en cualquier forma o soporte, escrita, oral o visual, aunque no se haya marcado expresamente como confidencial. Incluye, entre otros datos, documentación económica, registral, técnica o procesal; condiciones de negociación; identidad y datos de contacto de titulares, vendedores, acreedores, deudores, garantes, ocupantes, servicers y otros intervinientes; y la existencia de negociaciones no públicas."] },
  { type: "p", parts: ["También se incluye cualquier análisis o documento elaborado por el Usuario que reproduzca o permita deducir esa información."] },
  { type: "p", parts: ["2.2. No estará sujeta a las obligaciones de este compromiso la información que el Usuario pueda acreditar que:"] },
  { type: "ul", items: [
    ["a) era pública o pasó a serlo sin incumplimiento de este compromiso;"],
    ["b) conocía legítimamente antes de recibirla y no estaba obligado a mantenerla reservada;"],
    ["c) recibió lícitamente de un tercero autorizado para comunicarla;"],
    ["d) desarrolló de forma independiente, sin utilizar la información recibida; o"],
    ["e) UNIHABITAT autorizó previamente a divulgar por escrito."],
  ]},
  { type: "p", parts: ["2.3. La consideración de una información como confidencial no implica que UNIHABITAT sea titular del crédito, inmueble o documentación, ni que toda la información tenga automáticamente la consideración legal de secreto empresarial."] },
  { type: "h2", text: "3. Deber de confidencialidad y uso permitido" },
  { type: "p", parts: ["3.1. El Usuario utilizará la Información Confidencial exclusivamente para evaluar esta oportunidad y, en su caso, presentarla al tercero interesado que gestione. No podrá publicarla, comercializarla, utilizarla para otra oportunidad ni divulgarla para una finalidad ajena a este compromiso."] },
  { type: "p", parts: ["3.2. Podrá comunicar la información imprescindible a sus empleados, asesores profesionales, potenciales financiadores y coinversores que necesiten conocerla para evaluar esta oportunidad. Antes de facilitarles acceso, les informará de su carácter confidencial y se asegurará de que estén sujetos a un deber de confidencialidad adecuado."] },
  { type: "p", parts: ["El Usuario no podrá divulgarla indiscriminadamente a clientes, usuarios de la plataforma u otros terceros. Si necesita compartirla con un cliente concreto, deberá asegurarse previamente de que este asume por escrito una obligación de confidencialidad equivalente y la emplea únicamente para evaluar la oportunidad. La prohibición comprende cualquier forma de divulgación, incluidos el reenvío de correos, las capturas de pantalla, los mensajes de mensajería, los documentos compartidos y las comunicaciones verbales."] },
  { type: "p", parts: ["3.3. El Usuario aplicará medidas razonables de custodia y seguridad, limitará las copias a las necesarias y no compartirá sus credenciales. Responderá frente a UNIHABITAT por los incumplimientos de las personas a quienes haya facilitado el acceso, conforme a las reglas legales aplicables."] },
  { type: "p", parts: ["3.4. El Usuario comunicará a soporte@unihabitat.com, sin demora indebida desde que tenga conocimiento, cualquier acceso, pérdida o divulgación no autorizados, así como las medidas adoptadas para limitar sus consecuencias."] },
  { type: "h2", text: "4. No elusión" },
  { type: "p", parts: ["4.1. Durante los ", { bold: "veinticuatro meses" }, " siguientes a la aceptación de este compromiso o, si fuera anterior, a la primera recepción por el Usuario de Información Confidencial de la oportunidad, el Usuario no utilizará la Información Confidencial ni los contactos conocidos exclusivamente a través de esta oportunidad para excluir a UNIHABITAT de la operación o evitar el pago de los honorarios pactados en la cláusula 5."] },
  { type: "p", parts: ["4.2. La obligación comprende la adquisición directa o indirecta del activo, crédito o cartera identificados, realizada por el Usuario o por el tercero al que haya presentado, recomendado, asesorado, financiado o canalizado la oportunidad. También comprende la formalización mediante una sociedad o vehículo designado por el Usuario o por ese tercero para completar esa adquisición."] },
  { type: "p", parts: ["4.3. El Usuario no contactará directamente con los intervinientes identificados en la Información Confidencial con el propósito de prescindir de UNIHABITAT. Para gestionar contactos o negociaciones sobre la oportunidad utilizará el canal indicado por UNIHABITAT o escribirá a soporte@unihabitat.com."] },
  { type: "p", parts: ["4.4. La obligación de no elusión no se aplicará si el Usuario acredita que, antes de acceder a la información reservada, ya mantenía negociaciones concretas sobre el mismo activo, crédito o cartera con el interviniente correspondiente, o que obtuvo la oportunidad por una fuente independiente y lícita. Deberá comunicarlo a UNIHABITAT antes del acceso o, si advierte la coincidencia después, antes de utilizar la información para negociar."] },
  { type: "p", parts: ["4.5. Esta cláusula protege solo la oportunidad identificada. No restringe las relaciones generales del Usuario con los intervinientes ni operaciones distintas que no utilicen la Información Confidencial ni deriven de la presentación de esta oportunidad."] },
  { type: "h2", text: "5. Honorarios de UNIHABITAT" },
  { type: "p", parts: ["5.1. Salvo en los supuestos de la cláusula 4.4, si dentro de los veinticuatro meses siguientes a la aceptación o, si fuera anterior, a la primera recepción de Información Confidencial, el Usuario o un tercero comprendido en la cláusula 4 completa la adquisición de la oportunidad, el Usuario abonará a UNIHABITAT:"] },
  { type: "ul", items: [
    [{ bold: "NPL" }, " (compra o cesión de crédito): el ", { bold: "10 % del Precio de Compra" }, ", con un mínimo de ", { bold: "10.000 euros" }, "."],
    [{ bold: "Resto de operaciones" }, " (incluidas CDR, subastas y compraventas): el ", { bold: "5 % del Precio de Compra" }, ", con un mínimo de ", { bold: "5.000 euros" }, "."],
  ]},
  { type: "p", parts: ["En cada caso se aplicará el mayor importe entre el porcentaje y el mínimo. Las cantidades se expresan antes de IVA; se añadirá el IVA al tipo legal aplicable y se emitirá la factura correspondiente. Antes de aceptar, la ficha mostrará la modalidad, la tarifa aplicable y la definición del Precio de Compra."] },
  { type: "p", parts: ["5.2. A efectos de este compromiso, «", { bold: "Precio de Compra" }, "» es el precio final pactado en el contrato vinculante de adquisición del crédito, activo o derecho objeto de la oportunidad:"] },
  { type: "ul", items: [
    ["a) en un NPL, el precio de adquisición del crédito establecido en el contrato de cesión;"],
    ["b) en una CDR, el precio de la cesión del remate o del derecho objeto de la oportunidad, según el contrato que formalice la cesión;"],
    ["c) en una subasta, el precio final de adjudicación del activo o derecho objeto de la oportunidad;"],
    ["d) en una compraventa, el precio final pactado por el activo o derecho transmitido."],
  ]},
  { type: "p", parts: ["El precio aplazado se incluirá por su importe total pactado. Se excluyen el IVA, los impuestos y los gastos de formalización que no constituyan parte del precio pagado por la adquisición. Si se adquieren varios activos por un precio global, el importe atribuible al activo o cartera objeto de la oportunidad deberá constar en el contrato o en otro documento aceptado por comprador y transmitente; no podrá fijarlo unilateralmente ninguna de las Partes."] },
  { type: "p", parts: ["5.3. El Usuario que acepta este compromiso es el obligado al pago frente a UNIHABITAT, aunque la adquisición la complete un tercero al que haya presentado, recomendado, asesorado, financiado o canalizado la oportunidad, o una sociedad o vehículo designado para formalizarla. Los acuerdos privados entre el Usuario y el tercero no lo liberan de su obligación."] },
  { type: "p", parts: ["El tercero comprador no será deudor directo de UNIHABITAT por el solo hecho de comprar. Para que quede obligado directamente deberá aceptar un compromiso propio o el Usuario deberá acreditar que tiene facultades suficientes para contratar en su nombre."] },
  { type: "p", parts: ["5.4. Los honorarios se devengarán cuando el contrato vinculante de adquisición se perfeccione. Si el contrato está sometido a una condición suspensiva, se devengarán cuando esta se cumpla. El Usuario comunicará a UNIHABITAT la formalización dentro de los cinco días hábiles siguientes a conocerla y facilitará la información necesaria para comprobar el precio y calcular los honorarios, pudiendo ocultar los datos ajenos a esa comprobación."] },
  { type: "p", parts: ["UNIHABITAT emitirá la factura correspondiente y el Usuario la pagará dentro de los diez días hábiles siguientes a su recepción. Si una parte variable del precio se hace exigible posteriormente, se facturará la comisión adicional que corresponda cuando resulte exigible."] },
  { type: "p", parts: ["5.5. Si varias personas intervienen en la misma adquisición, no se cobrará más de una vez la comisión prevista en este compromiso por la misma oportunidad. Cualquier reparto entre intermediarios deberá acordarse por escrito."] },
  { type: "h2", text: "6. Revelación obligatoria" },
  { type: "p", parts: ["Si una norma o un requerimiento válido de una autoridad competente obliga al Usuario a revelar Información Confidencial, podrá comunicar exclusivamente la parte exigida. Siempre que sea legalmente posible, avisará previamente a UNIHABITAT para que pueda solicitar las medidas de protección que procedan."] },
  { type: "h2", text: "7. Datos personales" },
  { type: "p", parts: ["El Usuario utilizará los datos personales a los que acceda únicamente en la medida necesaria para evaluar esta oportunidad, con una base jurídica adecuada y medidas de seguridad proporcionales. No los utilizará para publicidad ni para finalidades ajenas."] },
  { type: "p", parts: ["Este compromiso no determina por sí mismo el papel de cada Parte en el tratamiento. Si el Usuario trata datos personales por cuenta de UNIHABITAT u otro responsable, deberá formalizarse previamente el acuerdo específico que corresponda. Las Partes cumplirán el Reglamento (UE) 2016/679 y la Ley Orgánica 3/2018, de 5 de diciembre."] },
  { type: "h2", text: "8. Devolución o supresión de la información" },
  { type: "p", parts: ["Cuando el Usuario deje de evaluar la oportunidad, se cierre su acceso o UNIHABITAT solicite la devolución o supresión de la Información Confidencial, el Usuario cesará en su uso y, dentro de los diez días hábiles siguientes a la solicitud, la devolverá o eliminará según se le indique y lo confirmará por escrito."] },
  { type: "p", parts: ["Podrá conservar la información cuya conservación exija la ley o sea necesaria para acreditar o defender derechos, así como las copias automáticas de seguridad que no puedan eliminarse selectivamente sin una actuación desproporcionada. La información conservada seguirá sometida a confidencialidad y no podrá reutilizarse para otros fines."] },
  { type: "h2", text: "9. Duración" },
  { type: "p", parts: ["Las obligaciones de confidencialidad y uso limitado se mantendrán durante ", { bold: "tres años" }, " desde la aceptación o, si fuera anterior, desde la primera recepción de Información Confidencial. La obligación de no elusión se mantendrá durante ", { bold: "veinticuatro meses" }, " desde ese mismo momento."] },
  { type: "p", parts: ["El cierre de la cuenta, la retirada de la oportunidad o el fin de las negociaciones no extinguirán las obligaciones ya asumidas. Lo anterior no limita las obligaciones legales aplicables a los datos personales ni la protección que corresponda a información que reúna los requisitos legales de secreto empresarial mientras los reúna."] },
  { type: "h2", text: "10. Incumplimiento" },
  { type: "p", parts: ["En caso de incumplimiento, UNIHABITAT podrá reclamar los honorarios devengados y los daños y perjuicios que procedan conforme a la ley, y solicitar las medidas de protección que legalmente procedan. No habrá penalización automática adicional ni doble indemnización por un mismo concepto o perjuicio."] },
  { type: "h2", text: "11. Aceptación electrónica y conservación de prueba" },
  { type: "p", parts: ["11.1. El Usuario declara que actúa en el ámbito de su actividad profesional o empresarial, o por cuenta de una entidad que lo hace. Esta declaración no limita los derechos irrenunciables que pudieran corresponderle si, atendiendo a la realidad de su actuación, tuviera la condición de consumidor."] },
  { type: "p", parts: ["11.2. UNIHABITAT conservará la versión íntegra aceptada, la oportunidad y modalidad identificadas, la tarifa mostrada, el identificador de la cuenta y de la entidad asociada, la fecha y hora, y la constancia de la acción afirmativa, y enviará al Usuario copia de la aceptación a su correo electrónico registrado. El Usuario podrá solicitar otra copia en soporte@unihabitat.com."] },
  { type: "h2", text: "12. Ley aplicable y jurisdicción" },
  { type: "p", parts: ["Este compromiso se rige por el derecho común español, en la medida en que la elección sea válida y sin perjuicio de las normas imperativas que correspondan. Las controversias se someterán a los juzgados y tribunales competentes conforme a la ley."] },
];

export type CompromisoCampos = {
  identificador?: string | null;
  modalidad?: string | null;
  activo?: string | null;
  intervinientes?: string | null;
  usuario?: string | null;
  entidad?: string | null;
};

function fillPart(part: LegalPart, reemplazos: Record<string, string>): LegalPart {
  if (typeof part === "string") {
    let text = part;
    for (const [token, value] of Object.entries(reemplazos)) {
      text = text.replaceAll(token, value);
    }
    return text;
  }
  let text = part.bold;
  for (const [token, value] of Object.entries(reemplazos)) {
    text = text.replaceAll(token, value);
  }
  return { bold: text };
}

export function compromisoBlocks(campos: CompromisoCampos = {}): LegalBlock[] {
  const reemplazos: Record<string, string> = {
    [COMPROMISO_PLACEHOLDERS.identificador]: (campos.identificador ?? "").trim() || COMPROMISO_PLACEHOLDERS.identificador,
    [COMPROMISO_PLACEHOLDERS.modalidad]: (campos.modalidad ?? "").trim() || COMPROMISO_PLACEHOLDERS.modalidad,
    [COMPROMISO_PLACEHOLDERS.activo]: (campos.activo ?? "").trim() || COMPROMISO_PLACEHOLDERS.activo,
    [COMPROMISO_PLACEHOLDERS.intervinientes]: (campos.intervinientes ?? "").trim() || COMPROMISO_PLACEHOLDERS.intervinientes,
    [COMPROMISO_PLACEHOLDERS.usuario]: (campos.usuario ?? "").trim() || COMPROMISO_PLACEHOLDERS.usuario,
    [COMPROMISO_PLACEHOLDERS.entidad]: (campos.entidad ?? "").trim() || COMPROMISO_PLACEHOLDERS.entidad,
  };
  return COMPROMISO_BLOCKS_BASE.map((block) => {
    if (block.type === "p") return { ...block, parts: block.parts.map((part) => fillPart(part, reemplazos)) };
    if (block.type === "ul") {
      return { ...block, items: block.items.map((item) => item.map((part) => fillPart(part, reemplazos))) };
    }
    return block;
  });
}

export function condicionesRegistroPlainText(): string {
  return blocksToPlainText(CONDICIONES_REGISTRO_BLOCKS);
}

export function compromisoPlainText(campos: CompromisoCampos = {}): string {
  return blocksToPlainText(compromisoBlocks(campos));
}
