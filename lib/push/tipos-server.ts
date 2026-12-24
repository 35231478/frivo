import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { ocorrenciasLigadas } from "@/lib/ocorrencias/quem-trata-server";
import { MODULO_DO_TIPO, tiposDoUsuario, type DefTipo, type QuemRecebe } from "@/lib/push/tipos";

/**
 * Os tipos de aviso desta pessoa NESTA empresa: o do escritório só com o módulo dele ligado (o envio já não sai: a chave
 * ficava na tela sem efeito); A34: as ocorrências só com Ocorrências ligadas (Configurações › Ocorrências). Usado nas
 * preferências e no sino. A despesa de campo fica para o técnico: o app avisa a aprovação sem depender do módulo.
 */
export async function tiposDaEmpresa(s: { empresaId: string; q: QuemRecebe }): Promise<DefTipo[]> {
  const tipos = tiposDoUsuario(s.q);
  const [desligados, semOcorrencias] = await Promise.all([
    tipos.some((t) => MODULO_DO_TIPO[t.id]) ? modulosDesligados(s.empresaId) : null,
    tipos.some((t) => t.id === "OCORRENCIA") ? ocorrenciasLigadas(s.empresaId).then((l) => !l) : false,
  ]);
  const doTecnico = s.q.restrito || !!s.q.temTecnico;
  return tipos.filter((t) => {
    if (t.id === "OCORRENCIA") return !semOcorrencias;
    const modulo = MODULO_DO_TIPO[t.id];
    return !modulo || (t.id === "DESPESA" && doTecnico) || empresaTemModulo(desligados, modulo);
  });
}
