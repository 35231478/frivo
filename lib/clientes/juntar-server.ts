import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { plural } from "@/lib/texto/plural";
import { formatarDocumento } from "@/lib/documento";
import { hojeBrasilia } from "@/lib/precos/tabela-vigente";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { idDoAvulso } from "@/lib/clientes/perfis";
import { levarContatosEMarcadores } from "@/lib/clientes/perfis-server";
import { rotuloHistorico } from "@/lib/clientes/exclusao-server";
import { MARCA_JUNTADO } from "@/lib/clientes/parecidos-server";
import { MSG_CLIENTE_FICA, MSG_DOCUMENTOS_DIFERENTES, MSG_MESMO_CADASTRO, camposDaJuncao, documentosDiferentes, nomeDoLocalJuntado, type Movimento, type PreviaJuncao } from "@/lib/clientes/juntar";

/**
 * JUNTAR DOIS CADASTROS (a qualidade do cadastro, 24/12). Tudo o que aponta para o cadastro que sai passa a apontar para
 * o que fica: OS, orçamentos, contratos, faturas, contas, notas, PMOC, locais (com os equipamentos), contatos (com o
 * acesso ao portal), anexos, conversas. As ligações saem do schema (Prisma DMMF): a tabela nova entra sozinha.
 *
 * Nenhuma linha é apagada. O que sai fica inativo, sem o CPF/CNPJ se quem fica não tinha, e com o rastro nos dois. Só
 * muda o dono: valores, datas, números e situação de cada registro continuam iguais. SQL direto para não mexer na data
 * de atualização de cada um.
 */
type Tx = Prisma.TransactionClient;
type Alvo = "Cliente" | "Fornecedor";
interface Ligacao { modelo: string; tabela: string; coluna: string; temId: boolean; /** Índice único com esta coluna: as outras colunas dele */ unico: string[] | null }

/** O histórico é de cada cadastro; o fornecedor ligado é tratado à parte (um por cliente) */
const FORA: Record<Alvo, ReadonlySet<string>> = { Cliente: new Set(["ClienteAlteracao", "Fornecedor"]), Fornecedor: new Set() };
const cache = new Map<Alvo, Ligacao[]>();
export function ligacoesDe(alvo: Alvo): Ligacao[] {
  const pronto = cache.get(alvo);
  if (pronto) return pronto;
  const nomeDaColuna = `${alvo[0].toLowerCase()}${alvo.slice(1)}Id`;
  const lista: Ligacao[] = [];
  for (const m of Prisma.dmmf.datamodel.models) {
    if (FORA[alvo].has(m.name)) continue;
    const campos = new Set(m.fields.filter((f) => f.kind === "object" && f.type === alvo && f.relationFromFields?.length).map((f) => f.relationFromFields![0]));
    // A coluna sem relação no schema (lembrete de pedido, envio de vídeo, licitação) também é do cadastro
    if (m.fields.some((f) => f.kind === "scalar" && f.name === nomeDaColuna)) campos.add(nomeDaColuna);
    const coluna = (campo: string) => { const f = m.fields.find((x) => x.name === campo)!; return f.dbName ?? f.name; };
    for (const campo of campos) {
      const chaves = [...m.uniqueFields, ...(m.primaryKey ? [m.primaryKey.fields] : [])].find((u) => u.includes(campo));
      lista.push({ modelo: m.name, tabela: m.dbName ?? m.name, coluna: coluna(campo), temId: m.fields.some((f) => f.name === "id"), unico: chaves ? chaves.filter((c) => c !== campo).map(coluna) : null });
    }
  }
  cache.set(alvo, lista);
  return lista;
}
const q = (s: string) => `"${s.replace(/"/g, "")}"`;

const ROTULO: Record<string, string> = {
  ContatoCliente: "contatos", Unidade: "locais", Equipamento: "equipamentos", AnexoCliente: "anexos", ComunicacaoPreferencia: "preferências de e-mail", ClienteMarcadorVinculo: "marcadores", AcessoPortalEvento: "linhas do histórico do portal",
  FornecedorContato: "contatos do fornecedor", FornecedorAnexo: "anexos do fornecedor", FornecedorMarcadorVinculo: "marcadores do fornecedor", ProdutoConversaoCompra: "conversões de compra",
  NotaFiscalProduto: "notas fiscais de produto", PedidoClienteLembrete: "lembretes de pedido", PortalVideoEnvio: "vídeos enviados pelo portal", Licitacao: "licitações", VeiculoManutencao: "manutenções de veículo",
};
const rotulo = (modelo: string) => ROTULO[modelo] ?? rotuloHistorico(modelo);
/** A ordem da prévia: o que a pessoa procura primeiro */
const ORDEM = ["OrdemServico", "Orcamento", "Contrato", "Medicao", "ContaReceber", "ContaPagar", "NotaFiscal", "Pmoc", "Unidade", "Equipamento", "ContatoCliente"];

/** Os que não passam: já existe um igual em quem fica (o mesmo marcador, o mesmo produto da nota). Continuam no outro. */
const semRepetir = (l: Ligacao) => (l.unico ? ` AND NOT EXISTS (SELECT 1 FROM ${q(l.tabela)} o WHERE o.${q(l.coluna)} = $2 AND ${l.unico.map((c) => `o.${q(c)} = t.${q(c)}`).join(" AND ") || "true"})` : "");

async function contar(db: Tx, alvo: Alvo, de: string, para: string): Promise<Movimento[]> {
  const partes = ligacoesDe(alvo).map((l) => `SELECT '${l.modelo}' AS modelo, count(*)::int AS n FROM ${q(l.tabela)} t WHERE t.${q(l.coluna)} = $1${semRepetir(l)}`);
  if (alvo === "Cliente") partes.push(`SELECT 'Equipamento' AS modelo, count(*)::int AS n FROM "equipamentos" e JOIN "unidades" u ON u."id" = e."unidade_id" WHERE u."cliente_id" = $1`);
  // $2 aparece em todas, mesmo quando nenhuma tem índice único
  const linhas = await db.$queryRawUnsafe<{ modelo: string; n: number }[]>(`SELECT modelo, sum(n)::int AS n FROM (${partes.join(" UNION ALL ")}) x WHERE $2::text IS NOT NULL GROUP BY modelo HAVING sum(n) > 0`, de, para);
  return linhas.map((l) => ({ id: l.modelo, rotulo: rotulo(l.modelo), n: l.n }));
}
async function mover(db: Tx, alvo: Alvo, de: string, para: string): Promise<Map<string, string[]>> {
  const ids = new Map<string, string[]>();
  for (const l of ligacoesDe(alvo)) {
    const linhas = await db.$queryRawUnsafe<{ id: string }[]>(`UPDATE ${q(l.tabela)} t SET ${q(l.coluna)} = $2 WHERE t.${q(l.coluna)} = $1${semRepetir(l)} RETURNING ${l.temId ? 't."id"' : "'' AS id"}`, de, para);
    if (linhas.length) ids.set(l.modelo, [...(ids.get(l.modelo) ?? []), ...linhas.map((x) => x.id)]);
  }
  return ids;
}
/** Dois tipos com o mesmo nome na tela ("outros registros") viram um; a ordem é a da tela */
function resumir(movimentos: Movimento[]): Movimento[] {
  const por = new Map<string, Movimento>();
  for (const m of movimentos) { const a = por.get(m.rotulo); if (a) a.n += m.n; else por.set(m.rotulo, { ...m }); }
  const pos = (m: Movimento) => { const i = ORDEM.indexOf(m.id); return i < 0 ? ORDEM.length : i; };
  return [...por.values()].sort((a, b) => pos(a) - pos(b) || Number(a.rotulo === "outros registros") - Number(b.rotulo === "outros registros") || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

interface Lado { chave: string; nome: string; documento: string | null; cliente: (Prisma.ClienteGetPayload<{ include: { fornecedor: true } }>) | null; fornecedor: Prisma.FornecedorGetPayload<object> | null }
async function lerLado(db: Tx, empresaId: string, chave: string): Promise<Lado | null> {
  const avulso = idDoAvulso(chave);
  if (avulso) {
    const f = await db.fornecedor.findFirst({ where: { id: avulso, empresaId, clienteId: null } });
    return f && { chave, nome: f.nome, documento: f.documento, cliente: null, fornecedor: f };
  }
  const c = await db.cliente.findFirst({ where: { id: chave, empresaId }, include: { fornecedor: true } });
  return c && { chave, nome: nomeExibido(c), documento: c.cpfCnpj, cliente: c, fornecedor: c.fornecedor };
}

export type Recusa = { ok: false; status: 400 | 404 | 409; erro: string };
interface Plano { fica: Lado; sai: Lado; campos: ReturnType<typeof camposDaJuncao>; previa: PreviaJuncao }

/** Só do fornecedor: as colunas têm outros nomes ("documento", "razaoSocial") */
const comoCadastro = (l: Lado): Record<string, unknown> => (l.cliente ? { ...l.cliente } : { ...l.fornecedor, cpfCnpj: l.fornecedor!.documento });
/** O fornecedor sem cliente visto com os nomes de coluna do cliente: o nome dele é o de exibição */
const avulsoComoCliente = (f: NonNullable<Lado["fornecedor"]>) => ({ ...f, cpfCnpj: f.documento, nome: f.razaoSocial || f.nome, nomeFantasia: f.razaoSocial ? f.nome : null });

async function planejar(db: Tx, empresaId: string, chaveFica: string, chaveSai: string): Promise<Plano | Recusa> {
  if (chaveFica === chaveSai) return { ok: false, status: 400, erro: MSG_MESMO_CADASTRO };
  const [fica, sai] = [await lerLado(db, empresaId, chaveFica), await lerLado(db, empresaId, chaveSai)];
  if (!fica || !sai) return { ok: false, status: 404, erro: "Cadastro não encontrado. Atualize a página." };
  if (!fica.cliente && sai.cliente) return { ok: false, status: 400, erro: MSG_CLIENTE_FICA };
  if (documentosDiferentes(fica.documento, sai.documento)) return { ok: false, status: 409, erro: MSG_DOCUMENTOS_DIFERENTES };

  const campos = camposDaJuncao(comoCadastro(fica), fica.cliente && !sai.cliente ? avulsoComoCliente(sai.fornecedor!) : comoCadastro(sai));
  const movimentos: Movimento[] = [];
  if (sai.cliente) movimentos.push(...await contar(db, "Cliente", sai.cliente.id, fica.cliente!.id));
  // Quem fica sem fornecedor recebe o do outro inteiro (só a ligação muda): o que ele tem vem junto do mesmo jeito
  if (sai.fornecedor) movimentos.push(...await contar(db, "Fornecedor", sai.fornecedor.id, fica.fornecedor?.id ?? ""));

  const avisos: string[] = [];
  if (sai.cliente && fica.cliente) {
    const [acessos, local, iguais] = await Promise.all([
      db.contatoCliente.count({ where: { empresaId, clienteId: sai.cliente.id, ativo: true, senha: { not: null } } }),
      db.unidade.findMany({ where: { empresaId, clienteId: { in: [sai.cliente.id, fica.cliente.id] } }, select: { nome: true, clienteId: true } }),
      db.contatoCliente.findMany({ where: { empresaId, clienteId: { in: [sai.cliente.id, fica.cliente.id] }, ativo: true }, select: { nome: true, clienteId: true } }),
    ]);
    if (acessos) avisos.push(`${plural(acessos, "acesso ao portal passa", "acessos ao portal passam")} a ver os dados dos dois cadastros.`);
    const nomes = (l: { nome: string; clienteId: string }[], id: string) => l.filter((x) => x.clienteId === id).map((x) => x.nome.trim().toLowerCase());
    const locaisIguais = nomes(local, sai.cliente.id).filter((n) => nomes(local, fica.cliente!.id).includes(n)).length;
    if (locaisIguais) avisos.push(`${plural(locaisIguais, "local tem", "locais têm")} o mesmo nome nos dois: o que chega leva “(${sai.nome})” no nome.`);
    const contatosIguais = nomes(iguais, sai.cliente.id).filter((n) => nomes(iguais, fica.cliente!.id).includes(n)).length;
    if (contatosIguais) avisos.push(`${plural(contatosIguais, "contato tem", "contatos têm")} o mesmo nome nos dois: ficam os dois, para conferir na ficha.`);
  }
  if (!fica.cliente?.ativo && !(fica.cliente === null && fica.fornecedor?.ativo)) avisos.push(`${fica.nome} está inativo e volta a ficar ativo.`);
  return {
    fica, sai, campos,
    previa: { fica: { chave: fica.chave, nome: fica.nome }, sai: { chave: sai.chave, nome: sai.nome }, movimentos: resumir(movimentos), completados: campos.completados, diferentes: campos.diferentes, avisos },
  };
}

export async function previaDaJuncao(empresaId: string, fica: string, sai: string): Promise<{ ok: true; previa: PreviaJuncao } | Recusa> {
  const p = await planejar(prisma, empresaId, fica, sai);
  return "previa" in p ? { ok: true, previa: p.previa } : p;
}

export interface QuemJunta { empresaId: string; usuarioId?: string | null; usuarioNome?: string | null }

/** Junta de vez, numa transação só: ou passa tudo ou não passa nada */
export async function juntarCadastros(quem: QuemJunta, chaveFica: string, chaveSai: string): Promise<{ ok: true; previa: PreviaJuncao } | Recusa> {
  const { empresaId } = quem;
  return prisma.$transaction(async (tx) => {
    // Uma junção por vez na empresa: dois cliques, ou A em B e B em A ao mesmo tempo
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`juntar-cadastros:${empresaId}`}))`;
    const p = await planejar(tx, empresaId, chaveFica, chaveSai);
    if (!("previa" in p)) return p;
    const { fica, sai, campos } = p;
    const movidos = new Map<string, string[]>();
    const somar = (m: Map<string, string[]>) => { for (const [k, v] of m) movidos.set(k, [...(movidos.get(k) ?? []), ...v]); };
    const levaDocumento = "cpfCnpj" in campos.dados;

    if (sai.cliente && fica.cliente) {
      const de = sai.cliente.id, para = fica.cliente.id;
      // Um principal só: o de quem fica; os locais de mesmo nome levam o nome de onde vieram
      const locais = await tx.unidade.findMany({ where: { empresaId, clienteId: { in: [de, para] } }, select: { id: true, nome: true, clienteId: true, principal: true } });
      const nomes = locais.filter((l) => l.clienteId === para).map((l) => l.nome);
      for (const l of locais.filter((x) => x.clienteId === de)) {
        const nome = nomeDoLocalJuntado(l.nome, nomes, sai.nome);
        nomes.push(nome);
        if (nome !== l.nome) await tx.unidade.update({ where: { id: l.id }, data: { nome } });
      }
      if (locais.some((l) => l.clienteId === para && l.principal)) await tx.unidade.updateMany({ where: { empresaId, clienteId: de, principal: true }, data: { principal: false } });
      if (await tx.contatoCliente.count({ where: { empresaId, clienteId: para, principal: true, ativo: true } })) await tx.contatoCliente.updateMany({ where: { empresaId, clienteId: de, principal: true }, data: { principal: false } });
      somar(await mover(tx, "Cliente", de, para));
    }

    // O fornecedor: quem fica sem o dele recebe o do outro; com os dois, tudo passa para o dele
    if (sai.fornecedor) {
      if (fica.fornecedor) {
        // sem-empresa: os dois cadastros foram lidos com a empresa em planejar()
        const principal = await tx.fornecedorContato.count({ where: { fornecedorId: fica.fornecedor.id, principal: true } });
        // sem-empresa: os dois cadastros foram lidos com a empresa em planejar()
        if (principal) await tx.fornecedorContato.updateMany({ where: { fornecedorId: sai.fornecedor.id, principal: true }, data: { principal: false } });
        if (fica.cliente && !sai.cliente) await levarContatosEMarcadores(tx, empresaId, sai.fornecedor.id, fica.cliente.id);
        somar(await mover(tx, "Fornecedor", sai.fornecedor.id, fica.fornecedor.id));
        const documento = !fica.fornecedor.documento && sai.fornecedor.documento;
        // sem-empresa: os dois cadastros foram lidos com a empresa em planejar()
        await tx.fornecedor.update({ where: { id: sai.fornecedor.id }, data: { ativo: false, ...(documento && { documento: null }), ...(!sai.cliente && { observacoes: rastroEmTexto(sai.fornecedor.observacoes, fica.nome, quem) }) } });
        const dados = fica.cliente ? {} : dadosDoAvulso(campos.dados);
        await tx.fornecedor.update({ where: { id: fica.fornecedor.id }, data: {
          ...dados, ativo: true, perfilFornecedor: fica.fornecedor.perfilFornecedor || sai.fornecedor.perfilFornecedor, ...(documento && { documento }),
          categoriaPadraoId: fica.fornecedor.categoriaPadraoId ?? sai.fornecedor.categoriaPadraoId, centroCustoPadraoId: fica.fornecedor.centroCustoPadraoId ?? sai.fornecedor.centroCustoPadraoId,
          ...(!fica.cliente && { observacoes: rastroDeQuemFica((dados as { observacoes?: string }).observacoes ?? fica.fornecedor.observacoes, sai, quem) }),
        } });
      } else {
        // sem-empresa: os dois cadastros foram lidos com a empresa em planejar()
        await tx.fornecedor.update({ where: { id: sai.fornecedor.id }, data: { clienteId: fica.cliente!.id } });
        if (!sai.cliente) await levarContatosEMarcadores(tx, empresaId, sai.fornecedor.id, fica.cliente!.id);
        movidos.set("Fornecedor", [sai.fornecedor.id]);
      }
    }

    if (sai.cliente) {
      await tx.cliente.update({ where: { id: sai.cliente.id }, data: { ativo: false, portalAtivo: false, ...(levaDocumento && { cpfCnpj: null }), ...("codigo" in campos.dados && { codigo: null }) } });
      await tx.clienteAlteracao.create({ data: {
        empresaId, clienteId: sai.cliente.id, acao: "JUNTADO_A_OUTRO", usuarioId: quem.usuarioId ?? null, usuarioNome: quem.usuarioNome?.trim() || null,
        alteracoes: [{ campo: "juntado", rotulo: MARCA_JUNTADO, de: null, para: comDocumento({ ...fica, documento: fica.documento || sai.documento }) }] as unknown as Prisma.InputJsonValue,
      } });
    }
    if (fica.cliente) {
      const { dados } = campos;
      await tx.cliente.update({ where: { id: fica.cliente.id }, data: {
        ...(dados as Prisma.ClienteUncheckedUpdateInput), ativo: true,
        perfilCliente: fica.cliente.perfilCliente || !!sai.cliente?.perfilCliente, portalAtivo: fica.cliente.portalAtivo || !!sai.cliente?.portalAtivo,
      } });
      await tx.clienteAlteracao.create({ data: {
        empresaId, clienteId: fica.cliente.id, acao: "JUNTADO", usuarioId: quem.usuarioId ?? null, usuarioNome: quem.usuarioNome?.trim() || null,
        // `ids` guarda o que veio de lá, para conferir depois; a tela mostra só a contagem
        alteracoes: [
          { campo: "juntado", rotulo: "Cadastro juntado", de: comDocumento(sai), para: comDocumento(fica) },
          ...p.previa.movimentos.map((m) => ({ campo: `trazido-${m.id}`, rotulo: `Trazido: ${m.rotulo}`, de: null, para: String(m.n) })),
          ...campos.completados.map((c) => ({ campo: c.campo, rotulo: c.rotulo, de: null, para: c.valor })),
          ...campos.diferentes.map((d) => ({ campo: `diferente-${d.campo}`, rotulo: `${d.rotulo} (era diferente no outro)`, de: d.sai, para: d.fica })),
          { campo: "ids", rotulo: "", de: null, para: null, ids: Object.fromEntries(movidos), origem: sai.chave },
        ] as unknown as Prisma.InputJsonValue,
      } });
    }
    return { ok: true as const, previa: p.previa };
  }, { timeout: 60_000, maxWait: 15_000 });
}

const comDocumento = (l: Lado) => (l.documento ? `${l.nome} (${formatarDocumento(l.documento)})` : l.nome);
const dia = () => hojeBrasilia().split("-").reverse().join("/");
const porQuem = (q: QuemJunta) => (q.usuarioNome?.trim() ? ` por ${q.usuarioNome.trim()}` : "");
/** Quem é só fornecedor não tem histórico de cadastro: o rastro vai nas observações */
const rastroEmTexto = (obs: string | null, destino: string, quem: QuemJunta) => [obs?.trim(), `${MARCA_JUNTADO} ${destino} em ${dia()}${porQuem(quem)}.`].filter(Boolean).join("\n");
const rastroDeQuemFica = (obs: string | null | undefined, sai: Lado, quem: QuemJunta) => [obs?.trim(), `Recebeu o cadastro ${comDocumento(sai)} em ${dia()}${porQuem(quem)}.`].filter(Boolean).join("\n");
/** Só as colunas que o fornecedor tem */
const COLUNAS_FORNECEDOR = new Set(Prisma.dmmf.datamodel.models.find((m) => m.name === "Fornecedor")!.fields.filter((f) => f.kind === "scalar").map((f) => f.name));
const dadosDoAvulso = (d: Record<string, unknown>) => Object.fromEntries(Object.entries(d).filter(([k]) => COLUNAS_FORNECEDOR.has(k)));
