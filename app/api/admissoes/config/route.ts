import { lerEnvio } from "@/lib/ao-mesmo-tempo/config";
import { conferirConfig } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest } from "next/server";
import { camposDesconhecidos, documentosDaEmpresa } from "@/lib/admissao/admissao";
import { configDaEmpresa, opcoesDaConfig, salvarConfig, type ConfigAdmissao, type ConfigEntrada } from "@/lib/admissao/admissao-server";
import { lerFila } from "@/lib/admissao/fila";
import { REPRESENTANTE_MAX } from "@/lib/assinatura-reforcada/regras";
import { corpo, guardaDoRh, responderAdmissao } from "@/lib/admissao/admissao-rotas";

/** Campo que o modelo usa e o sistema não conhece: a tela avisa, em vez de assinar em branco. E as opções dos documentos. */
const paraTela = async (empresaId: string, cfg: ConfigAdmissao) => ({ ...cfg, camposDesconhecidos: camposDesconhecidos(cfg.contratoModelo), ...(await opcoesDaConfig(empresaId, cfg.documentosAssinar)) });

/**
 * A configuração da admissão POR EMPRESA: modelo de contrato, orientações finais, lista de
 * documentos (obrigatórios × opcionais), validade padrão do link e o período de experiência.
 * Nada disto é hardcoded — o que varia entre empresas mora aqui.
 */
export async function GET() {
  const { ator, resposta } = await guardaDoRh();
  if (!ator) return resposta;
  return responderAdmissao(async () => {
    return paraTela(ator.empresaId, await configDaEmpresa(ator.empresaId));
  });
}

const ROTULOS = {
  contratoModelo: "Modelo de contrato", orientacoes: "Orientações finais", documentos: "Documentos pedidos", validadeDias: "Validade do link (dias)",
  experienciaDias: "Experiência (dias)", experienciaProrrogacaoDias: "Prorrogação (dias)",
  assinaturaReforcada: "Assinatura reforçada", representanteNome: "Nome do representante", representanteCargo: "Cargo do representante",
  documentosAssinar: "Documentos junto com o contrato",
};

function lerCampos(v: unknown): ConfigEntrada {
  const b = (v ?? {}) as Record<string, unknown>;
  return {
    contratoModelo: typeof b.contratoModelo === "string" ? b.contratoModelo : undefined,
    orientacoes: typeof b.orientacoes === "string" ? b.orientacoes : undefined,
    documentos: Array.isArray(b.documentos) ? documentosDaEmpresa(b.documentos) : undefined,
    validadeDias: typeof b.validadeDias === "number" ? b.validadeDias : undefined,
    experienciaDias: typeof b.experienciaDias === "number" ? b.experienciaDias : undefined,
    experienciaProrrogacaoDias: typeof b.experienciaProrrogacaoDias === "number" ? b.experienciaProrrogacaoDias : undefined,
    assinaturaReforcada: typeof b.assinaturaReforcada === "boolean" ? b.assinaturaReforcada : undefined,
    representanteNome: typeof b.representanteNome === "string" ? b.representanteNome.trim().slice(0, REPRESENTANTE_MAX) : undefined,
    representanteCargo: typeof b.representanteCargo === "string" ? b.representanteCargo.trim().slice(0, REPRESENTANTE_MAX) : undefined,
    documentosAssinar: Array.isArray(b.documentosAssinar) ? lerFila(b.documentosAssinar) : undefined,
  };
}

export async function PUT(req: NextRequest) {
  const { ator, resposta } = await guardaDoRh();
  if (!ator) return resposta;
  const envio = lerEnvio(await corpo(req));
  const { dados, recusa } = conferirConfig(envio, lerCampos(envio.corpo), await configDaEmpresa(ator.empresaId), ROTULOS, lerCampos);
  if (recusa) return recusa;
  return responderAdmissao(async () => {
    return paraTela(ator.empresaId, await salvarConfig(ator.empresaId, dados));
  });
}
