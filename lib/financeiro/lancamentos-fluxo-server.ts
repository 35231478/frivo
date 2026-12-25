/**
 * Os lançamentos que formam um valor do Fluxo de caixa mensal: os mesmos movimentos da tabela (movimentosDoMensal), do
 * mês, do lado (previsto ou realizado) e da linha clicada (o total, um grupo do plano ou uma categoria).
 */
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import { categoriasDaEmpresa, dosCentros, movimentosDoMensal } from "@/lib/financeiro/fluxo-caixa-server";
import { ROTULO_LADO_MENSAL, anoDoFluxo, gruposDoMensal, nomeDaCategoria, rotuloMesCurto } from "@/lib/financeiro/fluxo-mensal";
import { nomesDasContas } from "@/lib/financeiro/fluxo-diario";
import { SEM_VALOR, diasDoMes, listaDaUrl } from "@/lib/financeiro/relacao-contas";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { juntarFolhaDosCentros } from "@/lib/financeiro/sigilo-folha";
import { montarLancamentosDoValor, type LancamentosDoValor } from "@/lib/relatorios/lancamentos-valor";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { comCodigoNoNome } from "@/lib/financeiro/centros-custo";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

const TITULO = { recebimentos: "Total de recebimentos", pagamentos: "Total de pagamentos" } as const;

export async function lancamentosDaCelulaMensal(empresaId: string, sp: ParamsUrl, o: { semFolha?: boolean } = {}, agora: Date = new Date(), db: Db = prisma): Promise<LancamentosDoValor | null> {
  const ano = anoDoFluxo({ ano: um(sp.ano) }, Number(hojeBR(agora).slice(0, 4)));
  const mes = um(sp.mes) || "total", contasParam = um(sp.contas), centros = listaDaUrl(um(sp.centro));
  const lado = um(sp.lado) === "previsto" ? "previsto" as const : "realizado" as const;
  const tipo = um(sp.tipo) === "pagamentos" ? "pagamentos" as const : "recebimentos" as const;
  const grupo = um(sp.grupo), categoria = um(sp.categoria);
  if (mes !== "total" && !new RegExp(`^${ano}-(0[1-9]|1[0-2])$`).test(mes)) return null;
  const [fonte, categorias, listaCentros, folha] = await Promise.all([
    movimentosDoMensal(empresaId, ano, contasParam, agora, db), categoriasDaEmpresa(empresaId, db),
    centrosDaEmpresa(empresaId, db).then(comCodigoNoNome),
    folhaOculta(empresaId, o.semFolha, db),
  ]);
  const entrada = tipo === "recebimentos";
  const doLado = dosCentros(fonte[lado === "previsto" ? "previstos" : "realizados"], centros)
    .filter((m) => m.linha !== "TRANSFERENCIA" && m.linha !== "SALDO_INICIAL" && (m.tipo === "ENTRADA") === entrada && m.dia.startsWith(String(ano)));
  // O grupo e a categoria da linha, pela mesma conta da tabela (o nome da categoria)
  const doGrupo = grupo ? new Set(gruposDoMensal([...new Set(doLado.map((m) => nomeDaCategoria(m, categorias)))], categorias).find((g) => g.rotulo === grupo)?.categorias) : null;
  const naCelula = doLado.filter((m) => {
    const nome = nomeDaCategoria(m, categorias);
    return (mes === "total" || m.dia.startsWith(mes)) && (!categoria || nome === categoria) && (!doGrupo || doGrupo.has(nome));
  });
  const { linhas, total } = montarLancamentosDoValor(juntarFolhaDosCentros(naCelula, folha), { categorias, centros: listaCentros });
  const conta = nomesDasContas(fonte.extrato.contas, fonte.extrato.escolhidas);
  return {
    titulo: [ROTULO_LADO_MENSAL[lado], categoria || grupo || TITULO[tipo]].join(": "), periodo: mes === "total" ? `Total ${ano}` : rotuloMesCurto(mes), linhas, total,
    filtros: [
      `Conta: ${conta}`,
      ...(centros ? [`Centro de custo: ${centros.map((c) => (c === SEM_VALOR ? "(Sem centro de custo)" : listaCentros.find((x) => x.id === c)?.nome ?? c)).join(", ")}`] : []),
    ],
    links: [abrirLista()],
  };

  /** O realizado, no Extrato; o previsto, em Contas a receber ou a pagar */
  function abrirLista() {
    const dias = mes === "total" ? { de: `${ano}-01-01`, ate: `${ano}-12-31` } : diasDoMes(mes);
    const q = new URLSearchParams(dias);
    const id = categoria && categorias.find((c) => !c.grupo && c.nome === categoria)?.id;
    if (id) q.set("categoria", id);
    if (centros?.length === 1 && centros[0] !== SEM_VALOR) q.set("centro", centros[0]);
    if (lado === "previsto") return entrada ? { rotulo: "Contas a receber", href: `/financeiro/contas-receber?${q}` } : { rotulo: "Contas a pagar", href: `/financeiro/contas-pagar?${q}` };
    if (contasParam) q.set("contas", contasParam);
    q.set("card", entrada ? "RECEITAS_REALIZADAS" : "DESPESAS_REALIZADAS");
    return { rotulo: "Extrato", href: `/financeiro/extrato?${q}` };
  }
}
