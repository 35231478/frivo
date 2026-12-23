import { temModulo } from "@/lib/modulos/servidor";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";
import { tiposDoUsuario, type DefTipo, type QuemRecebe } from "@/lib/push/tipos";

/**
 * Os tipos de aviso desta pessoa NESTA empresa: o alarme do WhatsApp só com o módulo ligado (ele nasce desligado); A34:
 * as ocorrências só com Ocorrências ligadas (Configurações › Ocorrências). Usado nas preferências e no sino.
 */
export async function tiposDaEmpresa(s: { empresaId: string; q: QuemRecebe }): Promise<DefTipo[]> {
  const tipos = tiposDoUsuario(s.q);
  const [semWhatsapp, semOcorrencias] = await Promise.all([
    tipos.some((t) => t.id === "WHATSAPP_ALARME") ? temModulo(s.empresaId, "whatsapp").then((l) => !l) : false,
    tipos.some((t) => t.id === "OCORRENCIA") ? ocorrenciasLigadas(s.empresaId).then((l) => !l) : false,
  ]);
  return tipos.filter((t) => !(semWhatsapp && t.id === "WHATSAPP_ALARME") && !(semOcorrencias && t.id === "OCORRENCIA"));
}
