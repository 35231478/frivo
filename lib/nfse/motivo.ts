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
 * Sem palavra conhecida, vai a Dados fiscais (o caminho mais comum de uma recusa de configuração). A falha passageira
 * (sem conexão, emissor ou prefeitura fora do ar) não tem o que corrigir: sem atalho.
 *
 * Mês de quem emite nota (24/12): quando dá para saber QUAL campo a prefeitura recusou, `explicarMotivo` diz em
 * português o que está errado e o botão abre o cadastro já nesse campo (`?campo=`). O texto original continua na tela,
 * embaixo, para o contador e o suporte. Motivo desconhecido não é interpretado: fica só o texto original.
 *
 * Os Dados fiscais abrem pela tela do Financeiro (/financeiro/fiscal), a mesma da gaveta de Configurações, que quem
 * cuida das notas (Financeiro › Fiscal) sempre abre; o somente leitura (contador) não recebe atalho nenhum.
 */
import { ANCORA_ISS_MUNICIPIOS } from "@/lib/fiscal/iss-municipio";
import { ANCORA_IBSCBS } from "@/lib/nfse/ibscbs";
import { ANCORA_IBSCBS_PADRAO, hrefSecaoConfig } from "@/lib/navegacao/configuracoes";

export type AreaMotivo = "simples" | "emitente" | "iss" | "ibscbs" | "servico" | "tomador";
export interface AtalhoMotivo { area: AreaMotivo; rotulo: string; href: string }
/** O que está errado, em português, e o campo do cadastro onde se corrige */
export interface ExplicacaoMotivo { area: AreaMotivo; campo: string | null; texto: string; rotulo: string }

export const HREF_DADOS_FISCAIS = "/financeiro/fiscal";
/** Direto na gaveta de Serviços ("/configuracoes/servicos" só redireciona, e no meio do caminho a tela ficava em branco) */
export const HREF_SERVICOS = hrefSecaoConfig("servicos");

/** Os dois dados do Simples Nacional da NT 009 (nome no PlugNotas, no leiaute e nas mensagens das regras 319 e 455) */
const DADOS_DO_SIMPLES = /regimeApuracaoIBSCBSSN|regApIBSCBSSN|codigoAtividadeSN|cAtvSN|c[oó]digo da atividade do simples|regime de apura[cç][aã]o tribut[aá]ria pelo simples nacional para ibs/i;

const PALAVRAS: Record<AreaMotivo, RegExp> = {
  simples: DADOS_DO_SIMPLES,
  emitente: /certificad|senha|token|prestador|emitente|inscri[cç][aã]o municipal|inscricaomunicipal|regime|configura[cç]|credenci|habilitad|login|autoriza[cç][aã]o da prefeitura/i,
  iss: /munic[ií]pio de incid|codigocidadeincidencia|cidade de incid|local da presta|iss devido no local/i,
  ibscbs: /\bibs|cbs\b|classtrib|indop|reforma tribut/i,
  servico: /servico\.|servi[cç]o\b|c[oó]digo de servi|codigotributacao|codigo\b|lc ?116|item da lista|cnae|al[ií]quota|aliquota|tributa[cç]|exigibilidade|nbs/i,
  tomador: /tomador|endere[cç]o|\bcep\b|bairro|logradouro|razaosocial|raz[aã]o social/i,
};

const ROTULO: Record<AreaMotivo, string> = {
  simples: "Abrir dados do Simples Nacional",
  emitente: "Abrir dados fiscais",
  iss: "Abrir ISS por município",
  ibscbs: "Abrir IBS/CBS padrão",
  servico: "Abrir serviços",
  tomador: "Corrigir o cadastro do cliente",
};

const PASSAGEIRA = /fora do ar|sem conex[aã]o|sem resposta|tempo esgotado|time ?out|limitou as requisi|indispon[ií]vel|n[aã]o (recebeu|respondeu)/i;
/** Falha que passa sozinha: nada a corrigir no cadastro */
export const falhaPassageira = (motivo: string | null | undefined) => PASSAGEIRA.test(motivo ?? "");

type Campo = { campo: string; nome: string };
/** Os campos do JSON do PlugNotas (sem o "tomador." e o "endereco.") → o campo do cadastro do cliente e o nome dele */
const CAMPO_TOMADOR: Record<string, Campo> = {
  cpfCnpj: { campo: "cpfCnpj", nome: "CPF ou CNPJ" }, razaoSocial: { campo: "nome", nome: "razão social" }, email: { campo: "email", nome: "e-mail" },
  inscricaoMunicipal: { campo: "inscricaoMunicipal", nome: "inscrição municipal" }, inscricaoEstadual: { campo: "inscricaoEstadual", nome: "inscrição estadual" },
  cep: { campo: "cep", nome: "CEP" }, logradouro: { campo: "endereco", nome: "logradouro" }, numero: { campo: "numero", nome: "número do endereço" },
  bairro: { campo: "bairro", nome: "bairro" }, complemento: { campo: "complemento", nome: "complemento" }, estado: { campo: "estado", nome: "estado" },
  codigoCidade: { campo: "cidade", nome: "cidade" }, descricaoCidade: { campo: "cidade", nome: "cidade" },
};
const CAMPO_SERVICO: Record<string, Campo> = {
  codigo: { campo: "codigoLc116", nome: "código" }, codigoTributacao: { campo: "codigoMunicipal", nome: "código municipal" },
  cnae: { campo: "cnae", nome: "CNAE" }, aliquota: { campo: "aliquotaISS", nome: "alíquota de ISS" }, tipoTributacao: { campo: "nfseTributacao", nome: "tributação do ISS" },
  discriminacao: { campo: "discriminacaoPadrao", nome: "discriminação" },
};

const doCliente = ({ campo, nome }: Campo, texto: string): ExplicacaoMotivo => ({ area: "tomador", campo, texto, rotulo: `Corrigir ${nome} do cliente` });
const doServico = ({ campo, nome }: Campo, texto: string): ExplicacaoMotivo => ({ area: "servico", campo, texto, rotulo: `Corrigir ${nome} do serviço` });

/** "tomador.endereco.cep (obrigatório)", "servico.0.iss.aliquota (inválido)": cada campo reprovado pelo PlugNotas */
const CAMPO_REPROVADO = /\b(tomador|servico)((?:[.[\]]+\w+)+)\]?\s*(?:\(([^)]*)\))?/g;
const FALTANDO = /obrigat|required|vazi|n[aã]o informad|em branco/i;

function dosCampos(motivo: string): ExplicacaoMotivo[] {
  return [...motivo.matchAll(CAMPO_REPROVADO)].flatMap(([, dono, caminho, porque]) => {
    const folha = caminho.split(/[.[\]]+/).filter(Boolean).pop() ?? "";
    const c = (dono === "tomador" ? CAMPO_TOMADOR : CAMPO_SERVICO)[folha];
    if (!c) return [];
    const quem = dono === "tomador" ? "Cadastro do cliente" : "Cadastro do serviço";
    const texto = `${quem}: ${c.nome} ${FALTANDO.test(porque ?? "") ? "em branco" : "fora do formato aceito"}.`;
    return [dono === "tomador" ? doCliente(c, texto) : doServico(c, texto)];
  });
}

/** As recusas mais comuns das prefeituras, pelo texto (o código muda de cidade para cidade). A primeira que casar vale */
const RECUSAS: { quando: RegExp; diz: ExplicacaoMotivo }[] = [
  { quando: /(item|subitem|c[oó]digo).{0,40}(lista de servi[cç]o|servi[cç]o|tributa[cç][aã]o).{0,60}(inexist|inv[aá]lid|n[aã]o (?:[eé] |est[aá] |foi )?(existe|encontrad|cadastrad|permitid|habilitad))/i,
    diz: doServico(CAMPO_SERVICO.codigo, "A prefeitura não aceita o código deste serviço. Confira o código na lista de serviços da cidade.") },
  { quando: /al[ií]quota.{0,60}(inv[aá]lid|diferente|diverg|n[aã]o (confere|corresponde)|incorret|superior|inferior)/i,
    diz: doServico(CAMPO_SERVICO.aliquota, "A alíquota de ISS não é a que a prefeitura tem para este serviço.") },
  { quando: /cnae.{0,60}(inexist|inv[aá]lid|n[aã]o)/i, diz: doServico(CAMPO_SERVICO.cnae, "A prefeitura não aceita o CNAE deste serviço.") },
  { quando: /inscri[cç][aã]o municipal.{0,40}tomador|tomador.{0,40}inscri[cç][aã]o municipal/i,
    diz: doCliente(CAMPO_TOMADOR.inscricaoMunicipal, "A inscrição municipal do cliente não confere com a da prefeitura.") },
  { quando: /(cnpj|cpf).{0,30}(tomador|cliente)|tomador.{0,30}(cnpj|cpf)/i,
    diz: doCliente(CAMPO_TOMADOR.cpfCnpj, "A prefeitura não reconheceu o CPF ou CNPJ do cliente. Confira o número.") },
  { quando: /\bcep\b.{0,60}(inexist|inv[aá]lid|n[aã]o|obrigat)/i, diz: doCliente(CAMPO_TOMADOR.cep, "O CEP do cliente não foi aceito.") },
  { quando: /inscri[cç][aã]o municipal/i,
    diz: { area: "emitente", campo: null, texto: "A inscrição municipal da empresa não confere com a da prefeitura.", rotulo: "Abrir dados fiscais" } },
];

/**
 * O motivo em português, um por campo a corrigir (no máximo 3). Vazio = motivo que o Frivo não conhece ou que já chega
 * escrito em português pelo próprio Frivo (lib/nfse/regras): a tela mostra só o texto como veio.
 */
export function explicarMotivo(motivo: string | null | undefined): ExplicacaoMotivo[] {
  const t = (motivo ?? "").trim();
  if (!t || falhaPassageira(t)) return [];
  const campos = dosCampos(t).filter((e, i, l) => l.findIndex((o) => o.area === e.area && o.campo === e.campo) === i);
  if (campos.length) return campos.slice(0, 3);
  const r = RECUSAS.find((x) => x.quando.test(t));
  return r ? [r.diz] : [];
}

/** O motivo para uma linha da lista: a explicação; sem ela, o texto como veio */
export const motivoCurto = (motivo: string): string => explicarMotivo(motivo).map((e) => e.texto).join(" ") || motivo;

const areasPorPalavra = (t: string) => (Object.keys(PALAVRAS) as AreaMotivo[]).filter((a) => PALAVRAS[a].test(t));

/** Em que áreas o motivo toca, na ordem em que se corrige (a empresa antes do serviço, o serviço antes do cliente) */
export function areasDoMotivo(motivo: string | null | undefined): AreaMotivo[] {
  const t = (motivo ?? "").trim();
  if (!t || falhaPassageira(t)) return [];
  if (DADOS_DO_SIMPLES.test(t)) return ["simples"];
  const areas = areasPorPalavra(t);
  return areas.length ? areas : ["emitente"];
}

/**
 * Os atalhos do motivo, já com o endereço. `clienteId` liga o atalho do tomador (sem ele, ou sem poder editar
 * cliente, o atalho sai); `podeConfigurar` = Financeiro › Fiscal sem somente leitura (sem ele, nenhum atalho de
 * configuração). Nunca mais de 3: o mais específico primeiro. Com o campo errado conhecido (`explicarMotivo`), o atalho
 * abre o cadastro nele; `servicoId` = o serviço da nota, quando ela tem um só (com vários, abre a lista de serviços).
 */
export function atalhosDoMotivo(motivo: string | null | undefined, ctx: { clienteId?: string | null; servicoId?: string | null; podeConfigurar: boolean; podeEditarCliente: boolean }): AtalhoMotivo[] {
  const cliente = (campo?: string | null) => `/clientes/${encodeURIComponent(ctx.clienteId!)}/editar${campo ? `?campo=${campo}` : ""}`;
  const explicadas = explicarMotivo(motivo);
  const daArea = (area: Exclude<AreaMotivo, "tomador">): AtalhoMotivo => ({
    area, rotulo: ROTULO[area],
    href: area === "iss" ? `${HREF_DADOS_FISCAIS}#${ANCORA_ISS_MUNICIPIOS}`
      : area === "simples" ? `${HREF_DADOS_FISCAIS}#${ANCORA_IBSCBS}`
      : area === "ibscbs" ? `${HREF_DADOS_FISCAIS}#${ANCORA_IBSCBS_PADRAO}`
      : area === "servico" ? HREF_SERVICOS : HREF_DADOS_FISCAIS,
  });
  if (explicadas.length) {
    const doCampo = explicadas.flatMap((e): AtalhoMotivo[] => {
      if (e.area === "tomador") return ctx.clienteId && ctx.podeEditarCliente ? [{ area: e.area, rotulo: e.rotulo, href: cliente(e.campo) }] : [];
      if (!ctx.podeConfigurar) return [];
      if (e.area === "servico") {
        return ctx.servicoId
          ? [{ area: e.area, rotulo: e.rotulo, href: `${HREF_SERVICOS}&editar=${encodeURIComponent(ctx.servicoId)}&campo=${e.campo}` }]
          : [daArea("servico")];
      }
      return [{ area: e.area, rotulo: e.rotulo, href: HREF_DADOS_FISCAIS }];
    });
    // O que o motivo diz além dos campos ("certificado vencido; tomador.endereco.cep"): segue o atalho da área
    const resto = (motivo ?? "").replace(CAMPO_REPROVADO, " ");
    const outras = resto === motivo ? [] : areasPorPalavra(resto).filter((a) => a !== "tomador" && !explicadas.some((e) => e.area === a));
    return [...(ctx.podeConfigurar ? outras.map((a) => daArea(a as Exclude<AreaMotivo, "tomador">)) : []), ...doCampo]
      .filter((a, i, l) => l.findIndex((o) => o.href === a.href) === i).slice(0, 3);
  }
  const saida: AtalhoMotivo[] = [];
  for (const area of areasDoMotivo(motivo)) {
    if (area === "tomador") {
      if (ctx.clienteId && ctx.podeEditarCliente) saida.push({ area, rotulo: ROTULO.tomador, href: cliente() });
      continue;
    }
    if (ctx.podeConfigurar) saida.push(daArea(area));
  }
  return saida.slice(0, 3);
}

/** O serviço da nota quando é um só: é nele que está o campo recusado. Com vários, não dá para saber qual */
export function servicoUnico(itens: readonly { servicoId: string | null }[]): string | null {
  const ids = new Set(itens.map((i) => i.servicoId));
  return ids.size === 1 ? [...ids][0] : null;
}
