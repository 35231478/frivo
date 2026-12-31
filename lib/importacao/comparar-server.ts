/**
 * A prévia por cima do que já está no Frivo (lib/importacao/comparar): a linha que casou com um cliente, fornecedor,
 * serviço ou produto que já existe é comparada com ele. Igual fica de fora (nada é gravado); diferente diz o que muda
 * (`muda`, que não conta como aviso); o cadastro alterado no Frivo depois da importação que o trouxe avisa antes de a planilha trocar a correção.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resumoDasLinhas, type Analise } from "@/lib/importacao/motor";
import { umAvisoPorCategoria, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { MSG_IGUAL, avisoMexidoNoFrivo, diferencas, textoDasDiferencas } from "@/lib/importacao/comparar";

const MODELOS: Partial<Record<EntidadeImportacao, { model: string; delegate: string }>> = {
  clientes: { model: "Cliente", delegate: "cliente" },
  fornecedores: { model: "Fornecedor", delegate: "fornecedor" },
  servicos: { model: "Servico", delegate: "servico" },
  produtos: { model: "Produto", delegate: "produto" },
  // A planilha exportada que volta sem mudança não regrava 1.400 cadastros nem diz que atualizou
  unidades: { model: "Unidade", delegate: "unidade" },
  contatos: { model: "ContatoCliente", delegate: "contatoCliente" },
  equipamentos: { model: "Equipamento", delegate: "equipamento" },
  veiculos: { model: "Veiculo", delegate: "veiculo" },
  "centros-custo": { model: "CentroCusto", delegate: "centroCusto" },
};
/** O que vem em `dados` e não se compara por coluna: presente, a linha muda (o tipo do equipamento) */
const SEM_COLUNA: Partial<Record<EntidadeImportacao, string[]>> = { equipamentos: ["tipoRef"], produtos: ["categoriaNova"], "centros-custo": ["reativar"] };
/** Chaves e campos que a gravação não muda pela planilha */
const NAO_MUDA: Partial<Record<EntidadeImportacao, string[]>> = { veiculos: ["placa"], "centros-custo": ["nome"] };

const cacheCampos = new Map<string, string[]>();
/** Os campos simples do model (texto, número, data…): os que a planilha pode mudar */
function camposEscalares(model: string): string[] {
  let c = cacheCampos.get(model);
  if (!c) {
    const m = Prisma.dmmf.datamodel.models.find((x) => x.name === model);
    if (!m) throw new Error(`Model ${model} não existe no schema`);
    c = m.fields.filter((f) => f.kind === "scalar" || f.kind === "enum").map((f) => f.name);
    cacheCampos.set(model, c);
  }
  return c;
}

type Atual = Record<string, unknown> & { id: string; atualizadoEm?: Date; _count?: { unidades: number } };

export async function compararComOFrivo(entidade: EntidadeImportacao, analise: Analise, empresaId: string): Promise<Analise> {
  if (entidade === "produtos") { umAvisoPorCategoria(analise.linhas); analise.resumo = resumoDasLinhas(analise.linhas); }
  const m = MODELOS[entidade];
  if (!m) return analise;
  const linhas = analise.linhas.filter((l) => l.status === "atualizar" && l.existenteId && l.dados);
  if (!linhas.length) return analise;
  const ids = [...new Set(linhas.map((l) => l.existenteId!))];
  const select: Record<string, unknown> = Object.fromEntries(camposEscalares(m.model).map((c) => [c, true]));
  // O cliente sem unidade ganha a "Principal" ao ser gravado: esse não fica de fora
  if (entidade === "clientes") select._count = { select: { unidades: true } };
  const delegate = (prisma as unknown as Record<string, { findMany: (a: unknown) => Promise<Atual[]> }>)[m.delegate];
  const [atuais, itens] = await Promise.all([
    delegate.findMany({ where: { empresaId, id: { in: ids } }, select }),
    prisma.importacaoLoteItem.findMany({
      where: { empresaId, entidade, registroId: { in: ids }, desfeitoEm: null },
      select: { registroId: true, lote: { select: { criadoEm: true } } },
    }),
  ]);
  const porId = new Map(atuais.map((a) => [a.id, a]));
  // A última importação que criou ou atualizou cada cadastro
  const importadoEm = new Map<string, Date>();
  for (const i of itens) {
    const antes = importadoEm.get(i.registroId);
    if (!antes || i.lote.criadoEm > antes) importadoEm.set(i.registroId, i.lote.criadoEm);
  }

  // A categoria do produto se compara pelo id e se mostra pelo nome
  const categorias = entidade === "produtos" && linhas.some((l) => l.dados!.categoriaProdutoId)
    ? new Map((await prisma.categoriaProduto.findMany({ where: { empresaId }, select: { id: true, nome: true } })).map((c) => [c.id, c.nome])) : null;
  const nome = (id: string | null) => (id && categorias?.get(id)) || id;

  let mudou = false;
  for (const l of linhas) {
    const a = porId.get(l.existenteId!);
    if (!a) continue;
    // Casou pelo nome: o nome é a chave e não é gravado (lib/importacao/servidor, gravarLinha)
    // "Não" em principal só quer dizer que não vira o principal: não é mudança
    const naoVira = entidade === "unidades" && l.dados!.principal === false ? ["principal"] : [];
    const peloNome = l.chave?.startsWith("nome:") || (l.chave?.includes("|") && !l.chave.startsWith("ctmail:")) ? ["nome"] : [];
    const ds = diferencas(a, l.dados!, [...peloNome, ...naoVira, ...(NAO_MUDA[entidade] ?? [])])
      .map((d) => (d.campo === "categoriaProdutoId" ? { ...d, antes: nome(d.antes), depois: nome(d.depois) } : d));
    const semColuna = (SEM_COLUNA[entidade] ?? []).some((k) => l.dados![k] !== undefined);
    if (!ds.length && semColuna) continue;
    if (!ds.length) {
      if (entidade === "clientes" && !a._count?.unidades) continue;
      Object.assign(l, { status: "fora" as const, erros: [MSG_IGUAL], dados: undefined, existenteId: undefined, chave: undefined, avisos: undefined });
      mudou = true;
      continue;
    }
    const imp = importadoEm.get(a.id);
    const mexido = imp && a.atualizadoEm ? avisoMexidoNoFrivo(a.atualizadoEm, imp) : null;
    // O aviso do local que ocupa o Principal (lib/importacao/local-principal) fica antes do que muda
    l.muda = [l.muda, textoDasDiferencas(ds)].filter(Boolean).join(" ");
    if (mexido) l.avisos = [...(l.avisos ?? []), mexido];
    mudou = true;
  }
  if (mudou) analise.resumo = resumoDasLinhas(analise.linhas);
  return analise;
}
