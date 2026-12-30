/**
 * O Exportar (PDF, Excel e CSV) dos relatórios do catálogo que são telas de trabalho: Faturamento de contratos, Posição de
 * estoque, Custo de pessoal, Manutenções de contratos e Cumprimento de prazos. Cada um lê os mesmos dados da tela, com os
 * mesmos filtros do endereço, e pede a mesma permissão dela.
 */
import { idsNoEscopo } from "@/lib/escopo/proprios-server";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { ROTULO_SITUACAO_ESTOQUE } from "@/lib/estoque/regras";
import { ehUso, LABEL_USO } from "@/lib/estoque/categoria";
import { ABAS_ESTOQUE, FILTROS_SITUACAO, listarEstoque, SEM_CATEGORIA } from "@/lib/estoque/servidor";
import { painelFaturamentoContratos } from "@/lib/faturamento/painel-contratos-server";
import { retentavel, ROTULO_ETAPA, ROTULO_SITUACAO } from "@/lib/faturamento/rotina-contratos";
import { competenciaDe, REGIME_LABEL, rotuloCompetencia } from "@/lib/folha/calculo";
import { filtrarFolha } from "@/lib/folha/lista";
import { DEMITIDO_NO_MES } from "@/lib/folha/quem-entra";
import { folhaAtual, folhaFechada } from "@/lib/folha/server";
import { anoBR, mesBR, partesBR } from "@/lib/fuso";
import { PERMISSOES_EXPORTACAO, temRequisito } from "@/lib/importacao/servidor";
import { manutencoesDoMes, osCitadas, soOsVisiveis, temTecnico, type StatusMes } from "@/lib/contratos/relatorio-manutencoes-server";
import { prisma } from "@/lib/prisma";
import { lerPeriodo } from "@/lib/periodo";
import { pode, type Permissoes } from "@/lib/permissoes";
import { alvoDoRelatorio, relatorioCumprimento } from "@/lib/prazos/cumprimento-server";
import { PRAZOS, ROTULO_ESTADO, ROTULO_PRAZO, textoPercentual } from "@/lib/prazos/cumprimento";
import type { ColunaTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { formatarData, nomeMes } from "@/lib/utils";
import { rotuloPeriodicidade } from "@/lib/financeiro/contrato-previsao";

/** A sessão da tela ou, no Agendador, o responsável com a permissão de agora */
interface Usuario { id?: string; empresaId: string; permissoes: Permissoes | null | undefined; role?: string }
type Params = Record<string, string | undefined>;
interface Operacional { modulo: string; abre: (u: Usuario) => boolean; tabela: (u: Usuario, sp: Params, agora: Date) => Promise<RelatorioTabela> }

const texto = (titulo: string, largura = 18): ColunaTabela => ({ titulo, largura });
const dinheiro = (titulo: string): ColunaTabela => ({ titulo, tipo: "valor", largura: 16 });
const centavos = (vs: (number | null | undefined)[]) => vs.reduce<number>((s, v) => s + Math.round((v ?? 0) * 100), 0) / 100;
const total = (celulas: LinhaTabela["celulas"]): LinhaTabela => ({ estilo: "total", celulas });

export const LABEL_MANUTENCAO: Record<StatusMes, string> = { CONCLUIDO: "Concluído", EM_ANDAMENTO: "Em andamento", PENDENTE: "Pendente", ATRASADO: "Atrasado" };

export const OPERACIONAIS: Readonly<Record<string, Operacional>> = {
  "faturamento-contratos": {
    modulo: "financeiro", abre: (u) => pode(u.permissoes, "financeiro", "medicoes", u.role),
    async tabela(u, sp) {
      const periodo = lerPeriodo({ mes: sp.mes });
      const [ano, mes] = periodo.mes!.split("-").map(Number);
      const d = await painelFaturamentoContratos(u.empresaId, ano, mes);
      const soAtencao = sp.atencao === "1";
      const linhas = soAtencao ? d.linhas.filter((l) => l.execucao && retentavel(l.execucao.situacao)) : d.linhas;
      const situacao = (l: (typeof linhas)[number]) => {
        const e = l.execucao;
        if (!e) return l.previsto;
        const s = ROTULO_SITUACAO[e.situacao] ?? e.situacao;
        return e.situacao === "CONCLUIDA" || e.situacao === "CANCELADA" ? s : `${ROTULO_ETAPA[e.etapa] ?? e.etapa} · ${s}`;
      };
      const nf = (l: (typeof linhas)[number]) => { const n = l.execucao?.nf; return !n ? null : n.situacao === "PREFEITURA" ? "Na prefeitura" : n.situacao === "NAO_ACEITA" ? "Não aceita" : n.numero; };
      return {
        titulo: "Faturamento de contratos", arquivo: `faturamento-contratos-${periodo.mes}`,
        filtros: [`Competência: ${periodo.rotulo}`, ...(soAtencao ? ["Só com pendência"] : [])],
        secoes: [
          {
            titulo: "Faturamento automático", vazio: "Nenhum contrato com faturamento automático.",
            colunas: [texto("Cliente", 34), texto("Contrato", 14), texto("Frequência", 14), dinheiro("Valor (R$)"), texto("Situação", 28), texto("Fatura", 12), texto("Nota fiscal", 14), texto("Pendência", 40)],
            linhas: linhas.length ? [...linhas.map((l) => ({ celulas: [l.cliente, l.contratoNumero, l.frequencia, l.valor, situacao(l), l.execucao?.medicao?.numero ?? null, nf(l), l.execucao?.erro ?? null] })),
              total(["Total", null, null, centavos(linhas.map((l) => l.valor)), null, null, null, null])] : [],
          },
          ...(!soAtencao && d.manuais.length ? [{
            titulo: "Sem faturamento automático",
            colunas: [texto("Cliente", 34), texto("Contrato", 14), dinheiro("Valor (R$)"), texto("Fatura ou conta", 18), texto("Situação", 28)],
            linhas: [...d.manuais.map((m) => ({ celulas: [m.cliente, m.contratoNumero, m.valor, m.medicao?.numero ?? m.conta?.numero ?? null, m.medicao?.situacao ?? m.conta?.situacao ?? "Falta gerar"] })),
              total(["Total", null, centavos(d.manuais.map((m) => m.valor)), null, null])],
          }] : []),
        ],
      };
    },
  },
  "posicao-estoque": {
    modulo: "estoque", abre: (u) => pode(u.permissoes, "estoque", "visualizar", u.role) && temRequisito(PERMISSOES_EXPORTACAO.estoque, u.permissoes ?? ({} as Permissoes), u.role),
    async tabela(u, sp, agora) {
      const custo = usuarioVeCustoDeCompra(u);
      // A mesma aba da tela aberta sem nada no endereço
      const { itens, aba, situacao, busca, inativos, local } = await listarEstoque(u.empresaId, sp, { comCusto: custo, abaPadrao: "disponivel", todos: true });
      const uso = ehUso(sp.uso) ? LABEL_USO[sp.uso] : null;
      const categoria = !sp.categoria ? null : sp.categoria === SEM_CATEGORIA ? "Sem categoria"
        : (await prisma.categoriaProduto.findFirst({ where: { id: sp.categoria, empresaId: u.empresaId }, select: { nome: true } }))?.nome ?? null;
      const totalDe = (p: (typeof itens)[number]) => (p.custoMedio == null ? null : Math.round(Math.max(0, p.saldo + p.reservado) * p.custoMedio * 100) / 100);
      return {
        titulo: "Posição de estoque", arquivo: `posicao-estoque-${agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })}`,
        filtros: [`Posição em ${formatarData(agora)}`, `Mostrar: ${ABAS_ESTOQUE.find((a) => a.id === aba)!.label}`, ...(situacao ? [`Situação: ${FILTROS_SITUACAO[situacao]}`] : []), ...(local ? [`Local: ${local.nome}`] : []), ...(busca ? [`Busca: ${busca}`] : []), ...(categoria ? [`Categoria: ${categoria}`] : []), ...(uso ? [`Uso: ${uso}`] : []), ...(inativos ? ["Com os inativos"] : [])],
        secoes: [{
          titulo: "Produtos", vazio: "Nenhum produto encontrado.",
          colunas: [texto("Produto", 36), texto("Código", 10), texto("Un.", 7), { titulo: "Disponível", tipo: "numero", largura: 12 }, { titulo: "Reservado", tipo: "numero", largura: 12 }, { titulo: "Mínimo", tipo: "numero", largura: 10 },
            ...(custo ? [dinheiro("Custo médio (R$)"), dinheiro("Custo total (R$)")] : []), dinheiro("Preço (R$)"), texto("Situação", 18)],
          linhas: itens.length ? [...itens.map((p) => ({ celulas: [p.nome, p.codigo == null ? null : String(p.codigo), p.unidade, p.saldo, p.reservado, p.estoqueMinimo ?? null, ...(custo ? [p.custoMedio ?? null, totalDe(p)] : []), p.preco ?? null, ROTULO_SITUACAO_ESTOQUE[p.situacao]] })),
            ...(custo ? [total(["Total", null, null, null, null, null, null, centavos(itens.map(totalDe)), null, null])] : [])] : [],
        }],
      };
    },
  },
  "custo-pessoal": {
    modulo: "folha", abre: (u) => pode(u.permissoes, "financeiro", "folha", u.role),
    async tabela(u, sp, agora) {
      const { ano, mes } = partesBR(agora), atual = competenciaDe(ano, mes);
      // A tela é a do mês de hoje; o Agendador pede o mês do período. O mês passado já fechado sai da foto dele
      const competencia = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.mes ?? "") ? sp.mes! : atual;
      const foto = competencia < atual ? await folhaFechada(u.empresaId, competencia) : [];
      const busca = (sp.q ?? "").trim().slice(0, 100);
      const linhas = filtrarFolha(foto.length ? foto : (await folhaAtual(u.empresaId, competencia)).linhas, busca);
      const soma = (f: (l: (typeof linhas)[number]) => number) => centavos(linhas.map(f));
      return {
        titulo: "Custo de pessoal", arquivo: `custo-pessoal-${competencia}`,
        filtros: [`Competência: ${rotuloCompetencia(competencia, true)}`, ...(busca ? [`Busca: ${busca}`] : [])],
        secoes: [{
          titulo: "Por colaborador", vazio: "Nenhum colaborador ativo.",
          colunas: [texto("Colaborador", 32), texto("Função", 20), texto("Equipe", 18), texto("Contrato", 12), dinheiro("Base (R$)"), dinheiro("Adicionais (R$)"), dinheiro("Encargos (R$)"), dinheiro("Benefícios (R$)"), dinheiro("Descontos (R$)"), dinheiro("Custo total (R$)"), dinheiro("Custo-hora (R$)")],
          linhas: linhas.length ? [...linhas.map(({ custo: c, ...l }) => ({ celulas: [l.demitidoNoMes ? `${l.nome} (${DEMITIDO_NO_MES})` : l.nome, l.funcao, l.equipe, REGIME_LABEL[l.regime], ...(l.semDados ? Array(7).fill(null) : [c.base, centavos([c.adicional, c.horasExtras, c.fixos]), c.encargos, c.beneficios, c.descontos, c.total, c.custoHora])] })),
            total(["Total", null, null, null, soma((l) => l.custo.base), soma((l) => l.custo.adicional + l.custo.horasExtras + l.custo.fixos), soma((l) => l.custo.encargos), soma((l) => l.custo.beneficios), soma((l) => l.custo.descontos), soma((l) => l.custo.total), null])] : [],
        }],
      };
    },
  },
  manutencoes: {
    modulo: "contratos", abre: (u) => pode(u.permissoes, "contratos", "visualizar", u.role),
    async tabela(u, sp, agora) {
      const mes = Math.min(12, Math.max(1, Math.floor(Number(sp.mes)) || mesBR(agora))), ano = Math.floor(Number(sp.ano)) || anoBR(agora);
      const { itens, clientes } = await manutencoesDoMes(u.empresaId, ano, mes, agora);
      // Como na tela: o número, a situação e o técnico da OS só de quem a vê
      const visiveis = new Set(pode(u.permissoes, "ordens", "visualizar", u.role) ? await idsNoEscopo(u, "ordens", osCitadas(itens)) : []);
      const linhas = soOsVisiveis(itens, visiveis)
        .filter((i) => (!sp.situacao || i.statusMes === sp.situacao) && (!sp.tecnico || temTecnico(i, sp.tecnico)) && (!sp.cliente || i.clienteId === sp.cliente));
      // O contrato de vários locais, aberto: uma linha por local
      const porLocal: LinhaTabela[] = linhas.flatMap((i) => i.locais.map((l) => ({ celulas: [i.cliente, i.numero, l.nome, LABEL_MANUTENCAO[l.statusMes], formatarData(l.os?.previsaoConclusao ?? l.dataAgendada), l.os?.numero ?? null, l.os?.tecnicoNome ?? null] })));
      return {
        titulo: "Manutenções de contratos", arquivo: `manutencoes-contratos-${ano}-${String(mes).padStart(2, "0")}`,
        filtros: [`Período: ${nomeMes(mes)} de ${ano}`, ...(sp.situacao && sp.situacao in LABEL_MANUTENCAO ? [`Situação: ${LABEL_MANUTENCAO[sp.situacao as StatusMes]}`] : []),
          ...(sp.cliente ? [`Cliente: ${clientes.find((c) => c.value === sp.cliente)?.label ?? ""}`] : []), ...(sp.tecnico ? [`Colaborador: ${linhas.flatMap((l) => [l.os, ...l.locais.map((x) => x.os)]).find((o) => o?.tecnicoId === sp.tecnico)?.tecnicoNome ?? ""}`] : [])],
        secoes: [{
          titulo: "Contratos", vazio: "Nenhum contrato a atender neste mês.",
          colunas: [texto("Cliente", 34), texto("Contrato", 14), texto("Frequência", 14), dinheiro("Valor mensal (R$)"), texto("Situação", 14), { titulo: "Progresso", tipo: "percentual", largura: 12 }, texto("Locais feitos", 14), texto("Agendada", 12), texto("OS", 12), texto("Técnico", 22), texto("Última manutenção", 16)],
          linhas: linhas.length ? [...linhas.map((i) => ({ celulas: [i.cliente, i.numero, rotuloPeriodicidade(i), i.valorMensal, LABEL_MANUTENCAO[i.statusMes], i.progresso, i.locais.length ? `${i.locaisFeitos} de ${i.locais.length}` : null, formatarData(i.os?.previsaoConclusao ?? i.dataAgendada), i.os?.numero ?? null, i.os?.tecnicoNome ?? null, i.ultimaManutencao ? formatarData(i.ultimaManutencao) : null] })),
            total(["Total", null, null, centavos(linhas.map((i) => i.valorMensal)), null, null, null, null, null, null, null])] : [],
        }, ...(porLocal.length ? [{
          titulo: "Por local", colunas: [texto("Cliente", 34), texto("Contrato", 14), texto("Local", 28), texto("Situação", 14), texto("Agendada", 12), texto("OS", 12), texto("Técnico", 22)], linhas: porLocal,
        }] : [])],
      };
    },
  },
  "cumprimento-prazos": {
    modulo: "relatorios", abre: (u) => pode(u.permissoes, "relatorios", "visualizar", u.role) && pode(u.permissoes, "relatorios", "exportar", u.role),
    async tabela(u, sp, agora) {
      const periodo = lerPeriodo(sp, agora, { permitirTodos: true, padrao: "mes" });
      const alvo = { clienteId: sp.clienteId || null, contratoId: sp.contratoId || null };
      const [{ linhas, resumo }, { cliente, contrato }] = await Promise.all([
        relatorioCumprimento(u.empresaId, { gte: periodo.gte ?? undefined, lt: periodo.lt ?? undefined, ...alvo }, agora, u), alvoDoRelatorio(u.empresaId, alvo),
      ]);
      const resumoDe = (titulo: string, c: typeof resumo.geral) => ({ celulas: [titulo, c.cumpridos, c.descumpridos, c.semRegistro, c.causaCliente, textoPercentual(c)] });
      return {
        titulo: "Cumprimento de prazos", arquivo: `cumprimento-prazos-${agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })}`,
        filtros: [`Abertura: ${periodo.rotulo}`, ...(cliente ? [`Cliente: ${cliente.nomeFantasia || cliente.nome}`] : []), ...(contrato ? [`Contrato: ${contrato.numero}`] : [])],
        secoes: [
          {
            titulo: "Resumo", colunas: [texto("Prazo", 26), ...["Cumpridos", "Descumpridos", "Sem registro", "Causa do cliente"].map((t): ColunaTabela => ({ titulo: t, tipo: "numero", largura: 16 })), texto("Cumprimento", 14)],
            linhas: [...PRAZOS.map((p) => resumoDe(ROTULO_PRAZO[p], resumo[p])), { ...resumoDe("Geral", resumo.geral), estilo: "total" as const }],
          },
          {
            titulo: "Chamados", vazio: "Nenhum prazo a relatar no período.", larguraPrimeiraPdf: 70,
            colunas: [texto("Nº", 12), texto("Cliente", 34), texto("Contrato", 14), texto("Abertura", 12), ...PRAZOS.map((p) => texto(ROTULO_PRAZO[p], 18)), texto("Motivo", 30)],
            linhas: linhas.map((l) => ({ celulas: [l.numero, l.clienteNome, l.contratoNumero, formatarData(l.abertura), ...PRAZOS.map((p) => (l[p] ? ROTULO_ESTADO[l[p]!] : null)), l.motivo || null] })),
          },
        ],
      };
    },
  },
};

/** A pessoa pode exportar? Vale para os relatórios desta lista; os outros têm a sua própria regra */
export const podeExportarOperacional = (id: string, u: Omit<Usuario, "empresaId">): boolean => OPERACIONAIS[id]?.abre({ ...u, empresaId: "" }) ?? true;
