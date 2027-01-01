/**
 * NFS-e PR3 — a NOTA emitida pelo PlugNotas: regras puras (servidor, tela e testes usam as mesmas).
 *
 * De onde sai: da MEDIÇÃO (o documento de cobrança: tem os valores aprovados, o desconto, a conta a
 * receber e, em cada item, o serviço do catálogo com os dados fiscais). A OS concluída emite pela
 * medição em que ela entrou.
 *
 * O que vai em cada nota (POST /nfse do PlugNotas, um array de notas; enviamos uma por requisição):
 *   { idIntegracao, prestador: { cpfCnpj }, tomador: { cpfCnpj, razaoSocial, email?, endereco },
 *     servico: [ { codigo, codigoTributacao, discriminacao, cnae?, iss, responsavelRetencao?, retencao?, valor } ] }
 *
 * `retencao`: IR, PIS, COFINS, CSLL e INSS retidos, com os valores da fatura repartidos pelas notas
 * (lib/nfse/retencoes-nota.ts).
 *
 * Uma nota por código: a prefeitura (ex.: Senador Canedo) não aceita códigos diferentes na mesma
 * nota. Os itens de serviço são agrupados pelo que vai no `servico` da nota: código municipal
 * (`codigoTributacao`), LC 116, CNAE e a regra de ISS (tributação, alíquota, retido). Itens com o
 * mesmo código mas ISS diferente também vão em notas separadas (uma nota tem uma alíquota só).
 * Produtos não entram na NFS-e.
 */
import { cnpjValido, cpfValido, digitos } from "@/lib/documento";
import { formatarMoeda } from "@/lib/utils";
import { codigosPadraoNacional, pendenciasServicoNfse, servicoPlugNotas, type ServicoFiscal } from "@/lib/nfse/servico";
import { ehCodigoIbge, LABEL_AMBIENTE, separarLogradouro, type Ambiente, type Regime } from "@/lib/nfse/regras";
import { rotuloDaOs } from "@/lib/os/aceite";
import { retencaoPlugNotas, retencoesPorItem, somarRetencoes, type RetencaoNota } from "@/lib/nfse/retencoes-nota";
import { hrefNbsPorItem, nbsNaNota, pendenciaNbs, type EnvioNbs } from "@/lib/nfse/nbs";
import type { Detalhamento } from "@/lib/financeiro/retencoes";
import { classificacaoDoServico, pendenciasClassificacao, type ClassificacaoIbsCbs } from "@/lib/nfse/classificacao-ibscbs";
import { atividadeForaDoItem, ehAtividadeSn, pedeDadosIbsCbs, pendenciasIbsCbs as faltaNaEmpresa, type DadosIbsCbs, type SimplesNaNota } from "@/lib/nfse/ibscbs";
import { hrefDadosIbsCbs, hrefIbsCbsPadrao, hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { numeroFatura } from "@/lib/faturamento/fatura";

/* ───────── Status ───────── */
export const STATUS_NOTA = ["ENVIANDO", "PROCESSANDO", "CONCLUIDO", "REJEITADO", "CANCELADO", "INTERROMPIDO"] as const;
export type StatusNota = (typeof STATUS_NOTA)[number];
export const LABEL_STATUS_NOTA: Record<StatusNota, string> = {
  ENVIANDO: "Em transmissão",
  PROCESSANDO: "Em transmissão",
  CONCLUIDO: "Emitida",
  REJEITADO: "Falha na emissão",
  CANCELADO: "Cancelada",
  INTERROMPIDO: "Interrompida",
};
/** Nota "viva": os itens dela não podem entrar em outra nota */
export const STATUS_VIVOS: readonly StatusNota[] = ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"];
export const statusVivo = (s: string) => (STATUS_VIVOS as readonly string[]).includes(s);

/** Filtro "sem nota fiscal" da lista de medições (`?nota=sem`) */
export const FILTRO_SEM_NOTA = "sem";
/**
 * Medição ainda sem nota: sem NF registrada à mão, sem NF ligada e sem NFS-e viva. A mesma condição conta o card
 * "Em aberto" da central de notas e filtra a lista de medições do link dele (auditoria 05/12, F10).
 * A linha que a pessoa excluiu ("Excluir nota" da pronta para envio) sai de todos esses lugares: não é mais pendência.
 * A fatura só de produtos não espera NFS-e: a nota dela é a NF-e (lib/nfe/fatura-da-nfe-server).
 */
export const whereMedicaoSemNota = () => ({
  nfNumero: null, nfs: { none: {} }, notasFiscais: { none: { status: { in: [...STATUS_VIVOS] } } },
  nfseRascunho: { isNot: { excluidaEm: { not: null } } },
  OR: [{ itens: { some: { tipo: "SERVICO" as const } } }, { itens: { none: {} } }],
});
/** Nota que a prefeitura não aceitou (rejeitada) ou cujo envio parou no caminho (interrompida) */
export const STATUS_FALHA: readonly StatusNota[] = ["REJEITADO", "INTERROMPIDO"];
/**
 * A nota com falha que já não pede nada: todos os serviços dela estão em outra nota viva (corrigida e reemitida), a NF
 * foi registrada à mão, ou a fatura foi cancelada. No Conta Azul a nota corrigida é a mesma linha; no Frivo a reemissão
 * é outra nota, e sem esta regra a recusada ficava em "Com falha" para sempre. Com um serviço só ainda sem nota, continua.
 */
export const whereFalhaResolvida = () => {
  const viva = { status: { in: [...STATUS_VIVOS] } };
  return {
    status: { in: [...STATUS_FALHA] },
    OR: [
      { itens: { some: {}, every: { medicaoItem: { notasFiscaisItens: { some: { nota: viva } } } } } },
      { medicao: { nfNumero: { not: null }, notasFiscais: { none: viva } } },
      { medicao: { status: "CANCELADA" as const } },
    ],
  };
};
/** Esperando a resposta da prefeitura: a tela consulta sozinha */
export const aguardandoResposta = (s: string) => s === "ENVIANDO" || s === "PROCESSANDO";

/**
 * Situação devolvida pelo PlugNotas (consulta ou webhook) → status da nota. Desconhecida = null
 * (a nota fica como estava). Aceita variações de grafia (acento, feminino, "EXCEPTION").
 */
export function statusDaSituacao(situacao: unknown): StatusNota | null {
  const s = String(situacao ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();
  if (!s) return null;
  if (["CONCLUIDO", "CONCLUIDA", "AUTORIZADO", "AUTORIZADA"].includes(s)) return "CONCLUIDO";
  if (["PROCESSANDO", "EM_PROCESSAMENTO", "AGUARDANDO", "PENDENTE"].includes(s)) return "PROCESSANDO";
  if (["REJEITADO", "REJEITADA", "DENEGADO", "DENEGADA"].includes(s)) return "REJEITADO";
  if (["CANCELADO", "CANCELADA"].includes(s)) return "CANCELADO";
  if (["INTERROMPIDO", "INTERROMPIDA", "EXCEPTION", "EXCECAO", "ERRO"].includes(s)) return "INTERROMPIDO";
  return null;
}

/* ───────── Pré-validação: o que falta (com o link para corrigir) ───────── */
export type AreaPendencia = "emitente" | "medicao" | "tomador" | "servico" | "item" | "nota";
export interface Pendencia { area: AreaPendencia; texto: string; link?: string; rotuloLink?: string; itemId?: string; chave?: string }

// Direto na gaveta de Configurações: "/configuracoes/servicos" e "/configuracoes/dados-fiscais" só redirecionam, e no
// meio do caminho a tela ficava em branco.
const LINK_FISCAL = hrefSecaoConfig("dados-fiscais");
const LINK_SERVICOS = hrefSecaoConfig("servicos");

export interface EmitenteEmissao {
  /** status do emitente no Frivo (PR1): ATIVO = cadastrado no PlugNotas */
  status: string;
  cnpj: string | null;
  ambiente: Ambiente;
  /** ambiente em que o emitente foi cadastrado no PlugNotas */
  emitenteAmbiente: string | null;
  certificadoValidoAte: Date | null;
  /** o servidor tem o token do PlugNotas deste ambiente */
  tokenDisponivel: boolean;
  /** emissão em produção liberada (nesta leva: não, começamos em homologação) */
  producaoLiberada: boolean;
}

export function pendenciasEmitente(e: EmitenteEmissao, agora: Date = new Date()): Pendencia[] {
  const p: Pendencia[] = [];
  const add = (texto: string) => p.push({ area: "emitente", texto, link: LINK_FISCAL, rotuloLink: "Abrir Dados fiscais" });
  if (e.status !== "ATIVO" || !e.cnpj) {
    add("A empresa ainda não está ativa como emitente no PlugNotas.");
    return p;
  }
  if (e.emitenteAmbiente !== e.ambiente) {
    add(`O emitente foi cadastrado em ${LABEL_AMBIENTE[e.emitenteAmbiente as Ambiente] ?? "outro ambiente"}, mas a empresa está em ${LABEL_AMBIENTE[e.ambiente]}: salve os Dados fiscais de novo.`);
  }
  if (e.ambiente === "PRODUCAO" && !e.producaoLiberada) {
    add("A emissão em Produção ainda não está liberada: nesta fase as notas saem só em Homologação (testes).");
  }
  if (e.certificadoValidoAte && e.certificadoValidoAte.getTime() < agora.getTime()) add("O certificado digital venceu: envie o novo em Dados fiscais.");
  if (!e.tokenDisponivel) p.push({ area: "emitente", texto: "A emissão de NFS-e não está ligada. Fale com o suporte do Frivo." });
  return p;
}

/** Medição em que a NF pode sair: aprovada (e com o pedido de compra, se o cliente exige) */
export const STATUS_MEDICAO_EMITE = ["PC_RECEBIDO", "NF_EMITIDA", "BOLETO_GERADO", "PAGO"] as const;
export interface MedicaoEmissao {
  id: string; numero: string; status: string;
  /** Número de NF registrada à mão (Registrar NF) que não é nota emitida aqui */
  nfManual: string | null;
}

export function pendenciasMedicao(m: MedicaoEmissao, rotuloStatus: string): Pendencia[] {
  const link = `/financeiro/faturas/${m.id}`;
  if (m.status === "CANCELADA") return [{ area: "medicao", texto: `A fatura ${numeroFatura(m.numero)} está cancelada.`, link, rotuloLink: "Abrir a fatura" }];
  if (m.nfManual) return [{ area: "medicao", texto: `A fatura ${numeroFatura(m.numero)} já tem NF registrada à mão (nº ${m.nfManual}): outra não é emitida.`, link, rotuloLink: "Abrir a fatura" }];
  if (!(STATUS_MEDICAO_EMITE as readonly string[]).includes(m.status)) {
    return [{ area: "medicao", texto: `A fatura ${numeroFatura(m.numero)} precisa estar aprovada (e com o pedido de compra, se o cliente exige) antes da nota. Hoje está “${rotuloStatus}”.`, link, rotuloLink: "Abrir a fatura" }];
  }
  return [];
}

export interface TomadorEmissao {
  id: string; nome: string; cpfCnpj: string | null; email?: string | null;
  /** O tipo do cadastro: o que a tela mostra enquanto o cliente está sem documento */
  tipoPessoa?: string | null;
  endereco?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null;
  cidade?: string | null; estado?: string | null; cep?: string | null;
  /** Órgão público no cadastro: a nota avisa a prefeitura */
  orgaoPublico?: boolean | null;
  /** Só a da cidade da empresa: a prefeitura não conhece a inscrição de outro município */
  inscricaoMunicipal?: string | null;
  /** Código IBGE da cidade (resolvido pelo servidor a partir do CEP/cidade); null = não achado */
  codigoCidade: string | null;
}

/**
 * Cliente do exterior: a nota dele pede país, documento de lá e a tributação da exportação, que mudam com a cidade. O
 * Frivo ainda não envia; diz isso numa frase, em vez de cobrar CPF, UF e CEP que o cliente não tem. Estrangeiro com CPF
 * ou CNPJ (mora ou tem empresa aqui) segue o caminho de todos.
 */
const docBrasileiro = (d: string) => (d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false);
export const tomadorDoExterior = (t: { tipoPessoa?: string | null; cpfCnpj?: string | null }) => t.tipoPessoa === "ESTRANGEIRA" && !docBrasileiro(digitos(t.cpfCnpj ?? ""));
export const PENDENCIA_ESTRANGEIRO = "Cliente estrangeiro: emita a nota no site da prefeitura e registre o número dela na fatura.";

export function pendenciasTomador(t: TomadorEmissao, faturaId?: string): Pendencia[] {
  if (tomadorDoExterior(t)) {
    return [{ area: "tomador", texto: PENDENCIA_ESTRANGEIRO, ...(faturaId ? { link: `/financeiro/faturas/${faturaId}`, rotuloLink: "Abrir a fatura" } : {}) }];
  }
  const link = `/clientes/${t.id}/editar`;
  const p: Pendencia[] = [];
  const add = (texto: string) => p.push({ area: "tomador", texto, link, rotuloLink: "Editar o cliente" });
  const doc = digitos(t.cpfCnpj ?? "");
  // CPF/CNPJ não é obrigatório no cadastro (tela única, 22/12): a nota pede na hora de emitir
  if (!doc) add("CPF/CNPJ do cliente: informe para emitir a nota.");
  else if (!docBrasileiro(doc)) add("CPF/CNPJ do cliente inválido: confira os dígitos.");
  if (!t.nome?.trim()) add("Nome / razão social do cliente.");
  const falta = ([[t.endereco, "logradouro"], [t.numero, "número"], [t.bairro, "bairro"], [t.cidade, "cidade"]] as const)
    .filter(([v]) => !v?.toString().trim()).map(([, n]) => n as string);
  if (!/^[A-Za-z]{2}$/.test((t.estado ?? "").trim())) falta.push("UF");
  if (digitos(t.cep ?? "").length !== 8) falta.push("CEP");
  if (falta.length) add(`Endereço do cliente: ${falta.join(", ")}.`);
  else if (!ehCodigoIbge(t.codigoCidade)) add(`Não achamos o código IBGE da cidade do cliente (${t.cidade?.trim()}/${t.estado?.trim().toUpperCase()}, CEP ${digitos(t.cep ?? "")}): confira o CEP e a cidade.`);
  return p;
}

/* ───────── Itens e agrupamento ───────── */
export interface ServicoCatalogo extends ServicoFiscal { id: string }
export interface ItemEmissao {
  id: string;
  tipo: "SERVICO" | "PRODUTO";
  descricao: string;
  quantidade: number;
  valorTotal: number;
  servico: ServicoCatalogo | null;
  /** Já está numa nota viva (enviando, processando ou autorizada) */
  emNota?: boolean;
  /** "Cidade/UF" do local de prestação do item (OS, equipamentos, orçamento, contrato ou cliente); só para mostrar */
  local?: string | null;
}

/** As cidades de prestação dos itens de uma nota, sem repetir (a tela mostra onde o serviço foi feito) */
export const locaisDoGrupo = (g: { itens: readonly { item: Pick<ItemEmissao, "local"> }[] }): string[] =>
  [...new Set(g.itens.map(({ item }) => item.local).filter((x): x is string => !!x))];
export interface OpcoesNota {
  aliquotaPadrao: number | null; cnaeEmpresa: string | null;
  /** As retenções da fatura (calcularRetencoes): as federais vão para as notas, repartidas pelos itens */
  retencoes?: Pick<Detalhamento, "linhas"> | null;
  /** Reforma tributária: a classificação do IBS/CBS padrão da empresa (Dados fiscais), para o serviço sem a sua */
  ibscbsPadrao?: { ibscbsClassTribPadrao?: string | null; ibscbsIndOpPadrao?: string | null } | null;
  /** O envio da NBS ligado (lib/nfse/nbs-server › envioNbs); null/ausente = desligado, e a nota não muda */
  nbs?: EnvioNbs | null;
}

/** Pendências dos itens de serviço que ainda vão para nota: serviço do catálogo e os dados fiscais dele */
export function pendenciasItens(itens: readonly ItemEmissao[], o: OpcoesNota): Pendencia[] {
  const p: Pendencia[] = [];
  const vistos = new Set<string>();
  for (const it of itens) {
    if (it.tipo !== "SERVICO" || it.emNota || !(it.valorTotal > 0)) continue;
    if (!it.servico) {
      p.push({ area: "item", itemId: it.id, texto: `Item “${it.descricao}”: escolha o serviço do catálogo (de onde vêm os dados fiscais).` });
      continue;
    }
    if (vistos.has(it.servico.id)) continue;
    vistos.add(it.servico.id);
    const falta = pendenciasServicoNfse(it.servico, o.aliquotaPadrao);
    if (falta.length) {
      p.push({ area: "servico", texto: `Serviço “${it.servico.nome}”: falta ${falta.join(" e ")}.`, link: LINK_SERVICOS, rotuloLink: "Abrir Serviços" });
    }
  }
  return p;
}

const centavos = (v: number) => Math.round(v * 100);

/**
 * Rateia o desconto da medição pelos itens, proporcional ao valor, em centavos exatos (a sobra
 * de arredondamento vai para os itens de maior fração). A soma das partes = o desconto.
 */
export function ratearDesconto(valores: readonly number[], desconto: number): number[] {
  const total = valores.reduce((s, v) => s + centavos(v), 0);
  const d = Math.min(Math.max(centavos(desconto), 0), total);
  if (!total || !d) return valores.map(() => 0);
  const brutas = valores.map((v) => (centavos(v) * d) / total);
  const partes = brutas.map(Math.floor);
  let sobra = d - partes.reduce((s, x) => s + x, 0);
  const ordem = brutas.map((b, i) => ({ i, f: b - Math.floor(b) })).sort((a, b) => b.f - a.f || a.i - b.i);
  for (const { i } of ordem) { if (sobra <= 0) break; partes[i]++; sobra--; }
  return partes.map((c) => c / 100);
}

export type ServicoNota = ReturnType<typeof servicoPlugNotas>;
export interface GrupoNota {
  /** Assinatura fiscal (o que precisa ser igual para ir na mesma nota) */
  chave: string;
  rotulo: string;
  /** ISS por município: "Cidade/UF" da regra que valeu (null = a do cadastro do serviço) */
  municipio?: string | null;
  /** 17/12, item 2: onde o ISS é devido (vai na nota); null = sem o município do prestador */
  incidencia?: ServicoCatalogo["incidencia"];
  codigoLc116: string;
  codigoTributacao: string;
  aliquota: number;
  retido: boolean;
  itens: { item: ItemEmissao; desconto: number }[];
  /** Fatura em que cada serviço retém o seu: os impostos que esta nota retém e outra da mesma fatura não (ou com outra alíquota) */
  retem?: string[];
  /** IR, PIS, COFINS, CSLL e INSS retidos nesta nota (a parte dela nos valores da fatura) */
  retencoes: RetencaoNota[];
  valorServicos: number;
  valorDesconto: number;
  /** Base do `servico` da nota (sem valor e discriminação, que são da nota) */
  servico: Omit<ServicoNota, "valor" | "discriminacao">;
  discriminacao: string;
  /** Reforma tributária: a classificação do IBS/CBS dos itens desta nota (null = a nota vai sem o grupo, como hoje) */
  ibscbs: ClassificacaoIbsCbs | null;
}

export interface ContextoDiscriminacao {
  medicaoNumero: string; osNumeros?: string[];
  /** Referência pronta ("Fatura nº 2026-0012" no avulso); sem ela, "Medição MED-…" */
  referencia?: string;
  /** Contratos PR2: a observação da nota do contrato, no fim da discriminação */
  observacao?: string | null;
}

/** Valor em reais com espaço comum (o Intl usa espaço sem quebra, que algumas prefeituras recusam) */
const reais = (v: number) => formatarMoeda(v).replace(/\s/g, " ");

/** QA-17: "OS 2026-1, 2026-2" (um "OS" só); com o prefixo no número, "OS-1271, OS-1272" (sem "OS OS-") */
const listaDeOs = (numeros: string[]) =>
  numeros.some((n) => rotuloDaOs(n) === n.trim()) ? numeros.map(rotuloDaOs).join(", ") : `OS ${numeros.join(", ")}`;

/** Discriminação padrão: o texto base dos serviços, os itens (qtd × valor) e a referência. "|" quebra a linha no PDF. */
export function discriminacaoPadrao(g: Pick<GrupoNota, "itens">, ctx: ContextoDiscriminacao): string {
  const bases = [...new Set(g.itens.map(({ item }) => item.servico?.discriminacaoPadrao?.trim()).filter(Boolean))] as string[];
  const linhas = g.itens.map(({ item }) => {
    const q = item.quantidade;
    const unit = q ? item.valorTotal / q : item.valorTotal;
    return q && q !== 1
      ? `${item.descricao.trim()} — ${String(q).replace(".", ",")} x ${reais(unit)} = ${reais(item.valorTotal)}`
      : `${item.descricao.trim()} — ${reais(item.valorTotal)}`;
  });
  const ref = [ctx.referencia ?? `Fatura nº ${numeroFatura(ctx.medicaoNumero)}`, ...(ctx.osNumeros?.length ? [listaDeOs(ctx.osNumeros)] : [])].join(" · ");
  const obs = ctx.observacao?.replace(/\s+/g, " ").trim();
  // 17/12, item 2: o local da prestação vai na nota como informação (não muda onde o ISS é devido)
  const locais = locaisDoGrupo(g);
  return [...bases, ...linhas, ...(locais.length ? [`Local da prestação: ${locais.join(", ")}`] : []), `Ref.: ${ref}`, ...(obs ? [obs] : [])].join(" | ");
}

/** Tamanho máximo da discriminação (o padrão ABRASF aceita 2000 caracteres) */
export const MAX_DISCRIMINACAO = 2000;

/**
 * Agrupa os itens de SERVIÇO livres (fora de nota viva, com serviço do catálogo sem pendência) em
 * notas. `desconto`: o desconto total da medição, rateado por TODOS os itens (a parte dos produtos
 * não vai para a NFS-e). Ordem: a dos itens.
 */
export function agruparNotas(itens: readonly ItemEmissao[], desconto: number, o: OpcoesNota, ctx: ContextoDiscriminacao): GrupoNota[] {
  const descontos = ratearDesconto(itens.map((i) => i.valorTotal), desconto);
  // A parte de cada item de serviço nas retenções federais da fatura (base = o valor do item com o desconto)
  const bases = itens.map((i, k) => (i.tipo === "SERVICO" && i.valorTotal > 0 ? Math.max(Math.round((i.valorTotal - descontos[k]) * 100), 0) / 100 : 0));
  const retencoesItem = retencoesPorItem(bases, o.retencoes ?? { linhas: [] });
  // Fatura em que cada serviço retém o seu: uma nota por retenção (a prefeitura confere base × alíquota da nota)
  const mistas = (o.retencoes?.linhas ?? []).filter((l) => l.chave !== "iss" && l.porItem);
  const retencoesGrupo = new Map<string, RetencaoNota[][]>();
  const grupos = new Map<string, GrupoNota>();
  itens.forEach((item, idx) => {
    if (item.tipo !== "SERVICO" || item.emNota || !(item.valorTotal > 0) || !item.servico) return;
    if (pendenciasServicoNfse(item.servico, o.aliquotaPadrao).length) return;
    const { valor: _v, discriminacao: _d, ...base } = servicoPlugNotas(item.servico, { valor: 0, aliquotaPadrao: o.aliquotaPadrao, cnaeEmpresa: o.cnaeEmpresa });
    // ISS por município: itens de cidades diferentes com regra própria saem em notas separadas (uma por local)
    const municipio = item.servico.municipioIss ?? null;
    // (sem regra de cidade a chave é a de sempre: as notas já gravadas guardam a chave do grupo)
    // Incidência no local (exceção): uma nota por cidade de incidência. No prestador (o padrão) é uma só: a chave não muda.
    const incidencia = item.servico.incidencia ?? null;
    const noLocal = incidencia?.tipo === "LOCAL" ? [`incidencia:${incidencia.chave}`] : [];
    // Reforma tributária: uma classificação do IBS/CBS por nota (a DPS do Padrão Nacional tem um serviço só). Sem
    // classificação a chave é a de sempre (as notas já gravadas guardam a chave do grupo)
    const doServico = classificacaoDoServico(item.servico, o.ibscbsPadrao);
    // A NBS vai com o grupo do IBS/CBS (E0322) e a DPS tem um serviço só: uma NBS por nota. Envio desligado: nada muda
    const ibscbs = doServico && o.nbs ? { ...doServico, nbs: nbsNaNota(item.servico, o.nbs) } : doServico;
    const classificacao = ibscbs ? [`ibscbs:${ibscbs.classTrib}:${ibscbs.indOp ?? ""}`, ...(ibscbs.nbs ? [`nbs:${ibscbs.nbs.codigo ?? ""}`] : [])] : [];
    const retem = mistas.map((l) => ({ rotulo: l.rotulo, aliquota: l.porItem![idx]?.aliquota ?? null }));
    const retencao = mistas.length ? [`retencao:${retem.map((r) => r.aliquota ?? "").join(":")}`] : [];
    const chave = JSON.stringify([base.codigoTributacao, base.codigo, base.cnae ?? null, base.iss.tipoTributacao, base.iss.exigibilidade, Number(base.iss.aliquota), base.iss.retido, ...(municipio ? [municipio] : []), ...noLocal, ...classificacao, ...retencao]);
    let g = grupos.get(chave);
    if (!g) {
      g = {
        chave, rotulo: "", municipio, incidencia, codigoLc116: base.codigo, codigoTributacao: base.codigoTributacao, aliquota: Number(base.iss.aliquota), retido: base.iss.retido,
        retem: retem.filter((r) => r.aliquota != null).map((r) => r.rotulo), itens: [], retencoes: [], valorServicos: 0, valorDesconto: 0, servico: base, discriminacao: "", ibscbs,
      };
      grupos.set(chave, g);
      retencoesGrupo.set(chave, []);
    }
    g.itens.push({ item, desconto: descontos[idx] });
    retencoesGrupo.get(chave)!.push(retencoesItem[idx]);
    g.valorServicos = (centavos(g.valorServicos) + centavos(item.valorTotal)) / 100;
    g.valorDesconto = (centavos(g.valorDesconto) + centavos(descontos[idx])) / 100;
  });
  const lista = [...grupos.values()];
  const porCodigo = new Map<string, number>();
  for (const g of lista) porCodigo.set(g.codigoTributacao, (porCodigo.get(g.codigoTributacao) ?? 0) + 1);
  for (const g of lista) {
    g.retencoes = somarRetencoes(retencoesGrupo.get(g.chave) ?? []);
    const lc = g.codigoTributacao !== g.codigoLc116 ? ` (LC 116 ${g.codigoLc116})` : "";
    const iss = (porCodigo.get(g.codigoTributacao) ?? 0) > 1 ? ` · ISS ${String(g.aliquota).replace(".", ",")}%${g.retido ? " retido" : ""}` : "";
    const cidade = g.municipio ? ` · ISS de ${g.municipio}` : "";
    const retencao = mistas.length ? (g.retem?.length ? ` · com ${g.retem.join(", ")}` : " · sem retenção federal") : "";
    g.rotulo = `Código ${g.codigoTributacao}${lc}${iss}${cidade}${retencao}`;
    g.discriminacao = discriminacaoPadrao(g, ctx);
  }
  return lista;
}

/** Pendências de cada nota montada (discriminação vazia ou longa demais) */
export function pendenciasNotas(grupos: readonly Pick<GrupoNota, "chave" | "rotulo" | "discriminacao">[]): Pendencia[] {
  return grupos.flatMap((g) => {
    const t = g.discriminacao.trim();
    if (!t) return [{ area: "nota" as const, chave: g.chave, texto: `${g.rotulo}: escreva a discriminação do serviço.` }];
    if (t.length > MAX_DISCRIMINACAO) return [{ area: "nota" as const, chave: g.chave, texto: `${g.rotulo}: a discriminação passou de ${MAX_DISCRIMINACAO} caracteres (tem ${t.length}).` }];
    return [];
  });
}

/**
 * Reforma tributária: o que falta na classificação do IBS/CBS de cada nota que vai pelo Padrão Nacional (só lá ela é
 * enviada). Hoje: CST com tributação a declarar sem o indicador da operação (cIndOp, regra E0860 da NT 009). O link
 * leva aonde a classificação foi definida: o serviço ou o padrão da empresa. Com o envio da NBS ligado, também a NBS que
 * falta (E0322) ou que não está na tabela oficial (E0316).
 */
export function pendenciasIbsCbs(grupos: readonly Pick<GrupoNota, "chave" | "rotulo" | "ibscbs">[]): Pendencia[] {
  const daNbs = grupos.flatMap((g): Pendencia[] => {
    const falta = pendenciaNbs(g.ibscbs?.nbs);
    if (!falta) return [];
    const onde = falta.noServico ? { link: LINK_SERVICOS, rotuloLink: "Abrir Serviços" } : { link: hrefNbsPorItem(), rotuloLink: "Definir NBS do item" };
    return [{ area: "servico", chave: g.chave, texto: `${g.rotulo}: ${falta.texto}.`, ...onde }];
  });
  const daClassificacao = grupos.flatMap((g) => pendenciasClassificacao(g.ibscbs).map((falta): Pendencia => g.ibscbs!.origem === "servico"
    ? { area: "servico" as const, chave: g.chave, texto: `${g.rotulo}: falta ${falta} no cadastro do serviço.`, link: LINK_SERVICOS, rotuloLink: "Abrir Serviços" }
    : { area: "emitente" as const, chave: g.chave, texto: `${g.rotulo}: falta ${falta} na classificação padrão da empresa.`, link: hrefIbsCbsPadrao(), rotuloLink: "Abrir Dados fiscais" }));
  return [...daClassificacao, ...daNbs];
}

/**
 * Reforma tributária: o que falta em Dados fiscais para a nota do Simples Nacional que leva o grupo IBS/CBS (NT 009,
 * item 2.4: regime de apuração e código da atividade). Só com o envio ligado (lib/nfse/ibscbs › envioSimplesLigado).
 * A nota sem classificação não leva o grupo nem os dois dados: não é pendência.
 */
export function pendenciasSimplesIbsCbs(
  grupos: readonly Pick<GrupoNota, "chave" | "rotulo" | "ibscbs" | "codigoLc116">[], fiscal: ({ regimeTributario?: string | null } & Partial<DadosIbsCbs>) | null | undefined,
): Pendencia[] {
  const regime = (fiscal?.regimeTributario ?? null) as Regime | null;
  const comGrupo = grupos.filter((g) => g.ibscbs);
  if (!pedeDadosIbsCbs(regime) || !comGrupo.length) return [];
  const onde = { area: "emitente" as const, link: hrefDadosIbsCbs(), rotuloLink: "Abrir Dados fiscais" };
  const falta = faltaNaEmpresa(regime, fiscal);
  if (falta.length) return [{ ...onde, texto: `Falta em Dados fiscais, para a NFS-e com IBS e CBS: ${falta.join("; ")}.` }];
  const atividade = fiscal?.codigoAtividadeSn;
  if (!ehAtividadeSn(atividade)) return [];
  return comGrupo.flatMap((g) => {
    const fora = atividadeForaDoItem(atividade, g.codigoLc116);
    return fora ? [{ ...onde, chave: g.chave, texto: `${g.rotulo}: ${fora}. Em Dados fiscais está o ${atividade}.` }] : [];
  });
}

/* ───────── Corpo da nota no PlugNotas ───────── */
export interface DadosNota {
  /** idIntegracao: o id da nota no Frivo */
  id: string;
  prestadorCnpj: string;
  tomador: TomadorEmissao;
  servico: Omit<ServicoNota, "valor" | "discriminacao">;
  discriminacao: string;
  valorServicos: number;
  valorDesconto: number;
  /** IR, PIS, COFINS, CSLL e INSS retidos (vazio/ausente = o campo `retencao` não vai) */
  retencoes?: readonly RetencaoNota[];
  /** O emitente emite pelo Padrão Nacional (PlugNotas: nfse.config.nfseNacional): os códigos vão no formato nacional */
  padraoNacional?: boolean;
  /** Reforma tributária: a classificação do IBS/CBS (vai só no Padrão Nacional; null/ausente = a nota vai como hoje) */
  ibscbs?: ClassificacaoIbsCbs | null;
  /** Reforma tributária: regime de apuração e atividade do Simples Nacional (só com o envio ligado, e só com o grupo) */
  simples?: SimplesNaNota | null;
}

/** Leiaute da NT 009 da NFS-e Nacional no PlugNotas (inclui as regras da RTC007 para PIS/COFINS/CSLL retidos) */
export const VERSAO_ESQUEMA_IBSCBS = "RTC009";

/**
 * O grupo `ibscbs` do serviço no PlugNotas (NT 009 v1.02, grupo IBSCBS da DPS). O emissor só CLASSIFICA: CST e
 * cClassTrib (valores/trib) e o cIndOp; quem calcula base, alíquotas e valores é a Sefin (calculadora do IBS/CBS).
 *  - finalidadeNFSe 0 (nota normal: hoje é a única aceita; com RTC009 o PlugNotas exige o campo);
 *  - operacaoPessoal 0 (indFinal: não é operação de uso ou consumo pessoal);
 *  - cIndOp só quando o CST tem tributação a declarar (E0859/E0860).
 */
export function grupoIbsCbsPlugNotas(c: ClassificacaoIbsCbs) {
  return {
    finalidadeNFSe: 0,
    operacaoPessoal: 0,
    ...(c.comTributacao && c.indOp ? { codigoOperacao: c.indOp } : {}),
    valores: { tributacao: { cst: c.cst, cct: c.classTrib } },
  };
}

/** A classificação vai nesta nota? Só no Padrão Nacional, com classificação e sem pendência */
export const levaIbsCbs = (n: Pick<DadosNota, "padraoNacional" | "ibscbs">): n is Pick<DadosNota, "padraoNacional"> & { ibscbs: ClassificacaoIbsCbs } =>
  !!n.padraoNacional && !!n.ibscbs && !pendenciasClassificacao(n.ibscbs).length;

/** A nota no formato do POST /nfse do PlugNotas (o envio é um array com ela) */
export function corpoNotaPlugNotas(n: DadosNota) {
  const t = n.tomador;
  const { tipoLogradouro, logradouro } = separarLogradouro(t.endereco ?? "");
  const email = t.email?.trim();
  const retencao = retencaoPlugNotas(n.retencoes);
  // Padrão Nacional: código nacional de 6 dígitos e o municipal (3) só quando há (servico.ts › codigosPadraoNacional)
  const { codigoTributacao: municipal, ...servico } = n.servico;
  const codigos = n.padraoNacional ? codigosPadraoNacional(n.servico.codigo, municipal !== n.servico.codigo ? municipal : null) : null;
  const ibscbs = levaIbsCbs(n) ? grupoIbsCbsPlugNotas(n.ibscbs) : null;
  const simples = ibscbs ? n.simples ?? null : null;
  return {
    idIntegracao: n.id,
    prestador: { cpfCnpj: digitos(n.prestadorCnpj), ...(simples ? { regimeApuracaoIBSCBSSN: simples.regimeApuracao } : {}) },
    tomador: {
      cpfCnpj: digitos(t.cpfCnpj ?? ""),
      razaoSocial: t.nome.trim(),
      ...(t.inscricaoMunicipal?.trim() ? { inscricaoMunicipal: t.inscricaoMunicipal.trim() } : {}),
      ...(t.orgaoPublico ? { orgaoPublico: true } : {}),
      ...(email ? { email } : {}),
      endereco: {
        descricaoCidade: (t.cidade ?? "").trim(),
        cep: digitos(t.cep ?? ""),
        tipoLogradouro,
        logradouro,
        tipoBairro: "Bairro",
        codigoCidade: t.codigoCidade!,
        ...(t.complemento?.trim() ? { complemento: t.complemento.trim() } : {}),
        estado: (t.estado ?? "").trim().toUpperCase(),
        numero: (t.numero ?? "").trim(),
        bairro: (t.bairro ?? "").trim(),
      },
    },
    servico: [{
      ...(codigos ? { ...servico, ...codigos } : n.servico),
      discriminacao: n.discriminacao.trim(),
      // A NBS só acompanha o grupo do IBS/CBS (E0322), com o envio ligado (lib/nfse/nbs)
      ...(ibscbs && n.ibscbs?.nbs?.codigo ? { codigoNbs: n.ibscbs.nbs.codigo } : {}),
      ...(retencao ? { retencao } : {}),
      valor: { servico: n.valorServicos, ...(n.valorDesconto > 0 ? { descontoIncondicionado: n.valorDesconto } : {}) },
      ...(ibscbs ? { ibscbs } : {}),
      ...(simples ? { codigoAtividadeSN: simples.atividade } : {}),
    }],
    // Reforma tributária: o leiaute da NT 009 só quando a nota leva o grupo IBS/CBS (sem ele, nada muda)
    ...(ibscbs ? { versaoEsquema: VERSAO_ESQUEMA_IBSCBS } : {}),
  };
}

/* ───────── Respostas do PlugNotas ───────── */
const txt = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Resposta do POST /nfse: { documents: [{ id, idIntegracao }], protocol, message } → id e protocolo */
export function lerEmissao(corpo: unknown, idIntegracao: string): { id: string; protocolo: string | null } | null {
  const c = obj(corpo);
  const raiz = obj(c?.data) ?? c;
  const docs = Array.isArray(raiz?.documents) ? raiz!.documents as unknown[] : Array.isArray(corpo) ? corpo as unknown[] : raiz ? [raiz] : [];
  const doc = (docs.map(obj).find((d) => txt(d?.idIntegracao) === idIntegracao) ?? obj(docs[0]));
  const id = txt(doc?.id ?? doc?._id);
  if (!id) return null;
  const protocolo = txt(raiz?.protocol ?? raiz?.protocolo ?? c?.protocol ?? doc?.protocol ?? doc?.protocolo) || null;
  return { id, protocolo };
}

/**
 * Data "2026-10-29T10:00:00Z" ou "29/10/2026 10:00:00" → Date (inválida = null). Sem fuso ("2026-10-29T22:30:00",
 * "2026-10-29") é hora de Brasília, como a data no formato brasileiro: antes o `new Date` lia como hora do servidor
 * (UTC na Vercel) e a nota autorizada às 22:30 do dia 31 caía às 19:30, e a só com o dia caía no dia anterior — no
 * mês errado da central e do relatório (caçada fiscal F-5).
 */
export function lerData(v: unknown): Date | null {
  const s = typeof v === "string" ? v.trim() : "";
  const br = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?)?$/.exec(s);
  if (!br && !/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  // Date.UTC rola o dia/mês inexistente (13/45 vira fevereiro): recusa como o `new Date` recusava
  if (iso && new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3])).getUTCDate() !== +iso[3] || iso && +iso[2] > 12) return null;
  const d = br ? new Date(Date.UTC(+br[3], +br[2] - 1, +br[1], +(br[4] ?? 0) + 3, +(br[5] ?? 0), +(br[6] ?? 0)))
    : iso ? new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] ?? 0) + 3, +(iso[5] ?? 0), +(iso[6] ?? 0), +(iso[7] ?? "0").padEnd(3, "0")))
    : new Date(s.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}

export interface ResultadoConsulta {
  id: string | null;
  situacao: string;
  status: StatusNota | null;
  numero: string | null;
  /** O recibo provisório (RPS) que virou a nota, quando o PlugNotas informa */
  rpsNumero?: string | null;
  rpsSerie?: string | null;
  codigoVerificacao: string | null;
  mensagem: string | null;
  pdf: string | null;
  xml: string | null;
  autorizadaEm: Date | null;
}

/**
 * Resposta da consulta (lista ou objeto, direto ou em `data`) → o que interessa da nota `ids`
 * (o id no PlugNotas ou o idIntegracao). `numero` é o da NFS-e (numeroNfse), nunca o do RPS.
 */
export function lerConsulta(corpo: unknown, ids: { id?: string | null; idIntegracao?: string | null } = {}): ResultadoConsulta | null {
  const c = obj(corpo);
  const lista: unknown[] = Array.isArray(corpo) ? corpo : Array.isArray(c?.data) ? c!.data as unknown[] : obj(c?.data) ? [c!.data] : c ? [c] : [];
  const itens = lista.map(obj).filter(Boolean) as Record<string, unknown>[];
  const n = itens.find((i) => (ids.id && txt(i.id) === ids.id) || (ids.idIntegracao && txt(i.idIntegracao) === ids.idIntegracao)) ?? itens[0];
  if (!n) return null;
  const situacao = txt(n.situacao ?? n.status);
  const nfse = obj(n.nfse);
  const retorno = obj(n.retorno);
  // No resumo da consulta, `numero` e `serie` são os do RPS (docs.plugnotas.com.br, "Consultar resumo da nota"); no padrão
  // INFISC, `numero` é o da própria nota: ali o RPS fica vazio
  const rps = obj(n.rps);
  const infisc = /infisc/i.test(txt(n.padrao));
  return {
    id: txt(n.id) || null,
    situacao,
    status: statusDaSituacao(situacao),
    numero: txt(n.numeroNfse ?? n.numeroNFSe ?? nfse?.numero) || null,
    rpsNumero: infisc ? null : txt(rps?.numero ?? n.numero) || null,
    rpsSerie: infisc ? null : txt(rps?.serie ?? n.serie) || null,
    codigoVerificacao: txt(n.codigoVerificacao ?? nfse?.codigoVerificacao) || null,
    mensagem: txt(n.mensagem ?? n.motivo ?? retorno?.mensagem ?? retorno?.mensagemRetorno) || null,
    pdf: txt(n.pdf) || null,
    xml: txt(n.xml) || null,
    autorizadaEm: lerData(n.dataAutorizacao ?? n.autorizacao ?? n.dataEmissao ?? n.emissao),
  };
}
