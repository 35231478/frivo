/**
 * Frente F, item 3a: o MOTIVO DA FALHA de uma NFS-e com o atalho para onde se corrige. Regra pura, sem banco.
 *
 * O motivo vem do PlugNotas ou da prefeitura (lib/nfse/regras, mensagemErroPlugNotas), em texto livre e com os nomes
 * dos campos reprovados ("tomador.endereco.cep (obrigatório)"). Pelas palavras, ele aponta o lugar:
 *  - emitente (certificado, senha, inscrição municipal, regime, prestador, configuração da prefeitura) → Dados fiscais;
 *  - ISS no município de incidência → Dados fiscais, já na seção "ISS por município";
 *  - IBS/CBS (reforma tributária) → Dados fiscais, já na classificação padrão;
 *  - serviço (código, CNAE, alíquota, tributação, NBS) → Serviços;
 *  - tomador (endereço, CEP, CPF/CNPJ, razão social, e-mail) → cadastro do cliente.
 * Sem palavra conhecida, vai a Dados fiscais (o caminho mais comum de uma recusa de configuração).
 *
 * Os Dados fiscais abrem pela tela do Financeiro (/financeiro/fiscal), a mesma da gaveta de Configurações, que quem
 * cuida das notas (Financeiro › Fiscal) sempre abre; o somente leitura (contador) não recebe atalho nenhum.
 */
import { ANCORA_ISS_MUNICIPIOS } from "@/lib/fiscal/iss-municipio";
import { ANCORA_IBSCBS_PADRAO, hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

export type AreaMotivo = "emitente" | "iss" | "ibscbs" | "servico" | "tomador";
export interface AtalhoMotivo { area: AreaMotivo; rotulo: string; href: string }

export const HREF_DADOS_FISCAIS = "/financeiro/fiscal";
/** Direto na gaveta de Serviços ("/configuracoes/servicos" só redireciona, e no meio do caminho a tela ficava em branco) */
export const HREF_SERVICOS = hrefSecaoConfig("servicos");

const PALAVRAS: Record<AreaMotivo, RegExp> = {
  emitente: /certificad|senha|token|prestador|emitente|inscri[cç][aã]o municipal|inscricaomunicipal|regime|configura[cç]|credenci|habilitad|login|autoriza[cç][aã]o da prefeitura/i,
  iss: /munic[ií]pio de incid|codigocidadeincidencia|cidade de incid|local da presta|iss devido no local/i,
  ibscbs: /\bibs|cbs\b|classtrib|indop|reforma tribut/i,
  servico: /servico\.|servi[cç]o\b|c[oó]digo de servi|codigotributacao|codigo\b|lc ?116|item da lista|cnae|al[ií]quota|aliquota|tributa[cç]|exigibilidade|nbs/i,
  tomador: /tomador|endere[cç]o|\bcep\b|bairro|logradouro|razaosocial|raz[aã]o social/i,
};

const ROTULO: Record<AreaMotivo, string> = {
  emitente: "Abrir dados fiscais",
  iss: "Abrir ISS por município",
  ibscbs: "Abrir IBS/CBS padrão",
  servico: "Abrir serviços",
  tomador: "Corrigir o cadastro do cliente",
};

/** Em que áreas o motivo toca, na ordem em que se corrige (a empresa antes do serviço, o serviço antes do cliente) */
export function areasDoMotivo(motivo: string | null | undefined): AreaMotivo[] {
  const t = (motivo ?? "").trim();
  if (!t) return [];
  const areas = (Object.keys(PALAVRAS) as AreaMotivo[]).filter((a) => PALAVRAS[a].test(t));
  return areas.length ? areas : ["emitente"];
}

/**
 * Os atalhos do motivo, já com o endereço. `clienteId` liga o atalho do tomador (sem ele, ou sem poder editar
 * cliente, o atalho sai); `podeConfigurar` = Financeiro › Fiscal sem somente leitura (sem ele, nenhum atalho de
 * configuração). Nunca mais de 3: o mais específico primeiro.
 */
export function atalhosDoMotivo(motivo: string | null | undefined, ctx: { clienteId?: string | null; podeConfigurar: boolean; podeEditarCliente: boolean }): AtalhoMotivo[] {
  const saida: AtalhoMotivo[] = [];
  for (const area of areasDoMotivo(motivo)) {
    if (area === "tomador") {
      if (ctx.clienteId && ctx.podeEditarCliente) saida.push({ area, rotulo: ROTULO.tomador, href: `/clientes/${encodeURIComponent(ctx.clienteId)}/editar` });
      continue;
    }
    if (!ctx.podeConfigurar) continue;
    const href = area === "iss" ? `${HREF_DADOS_FISCAIS}#${ANCORA_ISS_MUNICIPIOS}`
      : area === "ibscbs" ? `${HREF_DADOS_FISCAIS}#${ANCORA_IBSCBS_PADRAO}`
      : area === "servico" ? HREF_SERVICOS : HREF_DADOS_FISCAIS;
    saida.push({ area, rotulo: ROTULO[area], href });
  }
  return saida.slice(0, 3);
}
