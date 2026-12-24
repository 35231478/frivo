import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Metadata } from "next";
import { pode } from "@/lib/permissoes";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  cn, formatarData, formatarMoeda, nomeMes,
  LABELS_STATUS_MEDICAO, CLASSE_STATUS_MEDICAO, LABELS_TIPO_MEDICAO,
} from "@/lib/utils";
import Link from "next/link";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { CalendarCheck, FileBarChart, Plus } from "lucide-react";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida } from "@/lib/listagem";
import { ORDEM_FATURAS, ORDEM_PADRAO_FATURAS } from "@/lib/listas/ordenacao";
import { SelecaoMassaProvider, CheckboxLinha, CheckboxPagina } from "@/components/acoes-massa/selecao";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { temAcaoMassa } from "@/lib/acoes-massa/acoes";
import type { Prisma } from "@prisma/client";
import { ConteudoUrl, ListaUrl, PaginacaoUrl, TabelaProUrl } from "@/components/listagem/lista-url";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { numeroFatura, rotuloStatusMedicao } from "@/lib/faturamento/fatura";
import { faturaSemAprovacao } from "@/lib/faturamento/fatura-detalhe";

import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { FiltrosMedicoes } from "@/components/financeiro/medicoes-filtros";
import { medicoesAguardando, resumoMedicoesAguardando, usaPedidoCliente } from "@/lib/pedido-cliente/server";
import { EtiquetaPedido } from "@/components/pedido-cliente/etiqueta-pedido";
import { ORIGEM_OBRA, whereMedicoes } from "@/lib/listas/filtros";
import { obrasDasMedicoesAntigas } from "@/lib/projetos/medicao-antiga-server";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { temFiltro } from "@/lib/listagem/tem-filtro";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

/** A situação na lista: "A emitir" (avulsa) e "Liberada" (cliente sem aprovação) como no detalhe */
const situacao = (m: Parameters<typeof faturaSemAprovacao>[0] & { cliente: { tipoFaturamento: string | null } }) =>
  rotuloStatusMedicao({ ...m, semAprovacao: faturaSemAprovacao({ ...m, tipoFaturamento: m.cliente.tipoFaturamento }) }, LABELS_STATUS_MEDICAO);

export const metadata: Metadata = { title: "Faturas" };

export default async function MedicoesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { busca = "" } = sp;
  const session = await exigirModuloNaPagina("financeiro");
  if (!pode(session.user.permissoes, "financeiro", "medicoes", session.user.role)) redirect("/sem-permissao");
  const empresaId = session.user.empresaId;

  // Período (pela data de criação): o seletor da lista; por padrão todo o período (como sempre foi).
  // Links antigos com dataInicio/dataFim valem como período personalizado.
  const periodo = lerPeriodo({ ...sp, de: sp.de ?? sp.dataInicio, ate: sp.ate ?? sp.dataFim }, new Date(), { permitirTodos: true, padrao: "todos" });
  const where = await ignorarAcento("Medicao", empresaId, whereMedicoes(empresaId, sp, periodo));
  // VF-13: ordenar pelas colunas (como Contas a receber); sem escolha, a mais nova primeiro
  const orderBy = ordemPrisma(lerOrdem(sp, ORDEM_FATURAS), ORDEM_FATURAS, ORDEM_PADRAO_FATURAS) as Prisma.MedicaoOrderByWithRelationInput[];
  // Seleção para exportar (Relatórios › Exportar); sem a permissão, a lista não mostra os checkboxes
  const massa = temAcaoMassa(session.user.permissoes, session.user.role, "faturas");

  // UX-4 (Y4): Medições no padrão das listas — paginação de servidor (sem o corte fixo de 100)
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp);
  const [total, clientes, resumoPedido, temObra] = await Promise.all([
    prisma.medicao.count({ where }),
    prisma.cliente.findMany({
      where: { empresaId, ativo: true },
      select: { id: true, nome: true, nomeFantasia: true },
      orderBy: { nome: "asc" },
    }),
    // Pedido do cliente (lib/pedido-cliente): a empresa usa? e o filtro rápido "Aguardando pedido"
    usaPedidoCliente(empresaId).then((u) => (u ? resumoMedicoesAguardando(where) : null)),
    // O-6: o filtro "Origem: Obra" só aparece para a empresa que tem obra
    prisma.projeto.count({ where: { empresaId } }).then((n) => n > 0),
  ]);
  const pagina = paginaValida(paginaPedida, porPagina, total);
  const medicoes = total
    ? await prisma.medicao.findMany({
        where,
        include: { cliente: { select: { id: true, nome: true, nomeFantasia: true, logo: true, tipoFaturamento: true } } },
        orderBy,
        ...janela(pagina, porPagina),
      })
    : [];
  const esperando = await medicoesAguardando(empresaId, medicoes.map((m) => m.id));
  // O-6 (PR B): a medição que é de obra (item com OS da obra ou com o orçamento que a originou) aponta para a obra
  const verObras = pode(session.user.permissoes, "projetos", "visualizar", session.user.role);
  const obras = await obrasDasMedicoesAntigas(empresaId, medicoes.map((m) => m.id));
  // A etiqueta abre a gaveta do pedido; a fatura "Aguardando pedido" já diz isso no status, então só as outras ganham a etiqueta
  const etiqueta = (m: { id: string; status: string }) => (esperando.has(m.id) && m.status !== "AGUARDANDO_PC"
    ? <EtiquetaPedido situacao={{ aguardando: true, pedido: null }} alvo={{ medicaoId: m.id }} /> : null);

  return (
    <SelecaoMassaProvider entidade="faturas" idsPagina={medicoes.map((m) => m.id)} total={total}>
    <ListaUrl chave="medicoes" paramBusca="busca" qAtual={busca}>
    <div className="space-y-6">
      {/* FIN-05/FIN-08: o mesmo cabeçalho de lista de Contas a receber (sem contador) e quebra de linha no celular */}
      <div className="flex items-center justify-between gap-3 flex-wrap" data-cabecalho-medicoes>
        <div className="flex items-center gap-3">
          <div className="p-2 bg-surface-alt rounded-lg"><FileBarChart className="w-5 h-5 text-ink-muted" /></div>
          <h1 className="page-title">Faturas</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 relative">
          {/* Faturar o mês (PR3): o caminho do mês é a tela A faturar (o "Gerar medições do mês" saiu nos ajustes) */}
          <Link href="/financeiro/faturar" className="btn-secondary" data-faturar-mes><CalendarCheck className="w-4 h-4" aria-hidden /> Faturar o mês</Link>
          <Link
            href="/financeiro/faturas/nova"
            className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-all shadow-sm hover:shadow"
          >
            <Plus className="w-4 h-4" /> Nova fatura
          </Link>
        </div>
      </div>

      <PainelDaLista>
      <FiltrosMedicoes
        periodo={periodoTela(periodo)}
        resumoPedido={resumoPedido}
        opcoes={{
          status: Object.entries(LABELS_STATUS_MEDICAO).map(([value, label]) => ({ value, label })),
          tipos: Object.entries(LABELS_TIPO_MEDICAO).map(([value, label]) => ({ value, label })),
          clientes: clientes.map((c) => ({ value: c.id, label: nomeExibido(c) })),
          origens: temObra ? [{ value: ORIGEM_OBRA, label: "Obra" }] : [],
        }}
      />

      <div className="card overflow-hidden">
        <ConteudoUrl>
          {medicoes.length === 0 ? (
            temFiltro(sp, ["tipo"]) || periodo.tipo !== "todos"
              ? <SemResultado filtros={["tipo"]} busca={busca} periodo={periodo.tipo !== "todos"} />
              : <PrimeiraVez frase="Nenhuma fatura emitida." acao={<AcaoVazio rotulo="Nova fatura" href="/financeiro/faturas/nova" />} />
          ) : (
            <TabelaProUrl
              tela="medicoes"
              cartoes={
                <ul className="divide-y divide-surface-border" data-cartoes>
                  {medicoes.map((m) => {
                    const cliente = nomeExibido(m.cliente);
                    return (
                      <li key={m.id} data-cartao={m.id} className="flex items-start gap-3 px-4 py-3">
                        {massa && <span className="pt-0.5"><CheckboxLinha id={m.id} rotulo={numeroFatura(m.numero)} /></span>}
                        <Link prefetch={false} href={`/financeiro/faturas/${m.id}`} className="block min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className={cn(PLANILHA.codigo, "text-primary-600")}>{numeroFatura(m.numero)}</p>
                            <p className="font-semibold text-ink tabular-nums shrink-0">{formatarMoeda(Number(m.valorLiquido))}</p>
                          </div>
                          <div className="flex items-center gap-2 mt-1 min-w-0">
                            <AvatarCliente nome={cliente} logoUrl={m.cliente.logo} size={24} />
                            <p className="text-sm text-ink font-medium truncate">{cliente}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-xs text-ink-muted">
                            <span className={CLASSE_STATUS_MEDICAO[m.status]}>{situacao(m)}</span>
                            {etiqueta(m)}
                            <span>{m.avulsa ? "Fatura avulsa" : LABELS_TIPO_MEDICAO[m.tipo]}</span>
                            {obras.get(m.id) && <span className="text-acento font-medium" data-obra-medicao={obras.get(m.id)!.numero}>Obra {obras.get(m.id)!.numero}</span>}
                            {m.mes && <span>· {nomeMes(m.mes)}/{m.ano}</span>}
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              }
              colunas={[
                ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
                { id: "numero", titulo: "Número", largura: 136, ordenar: "numero", obrigatoria: true },
                { id: "cliente", titulo: "Cliente", ordenar: "cliente", obrigatoria: true },
                { id: "tipo", titulo: "Tipo", largura: 128, ordenar: "tipo" },
                { id: "referencia", titulo: "Referência", largura: 120, ordenar: "referencia" },
                { id: "status", titulo: "Situação", largura: 144, ordenar: "status" },
                { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, ordenar: "valor", obrigatoria: true },
                { id: "criado", titulo: "Criada", largura: 92, ordenar: "criado", oculta: true },
              ]}
              linhas={medicoes.map((m) => {
                const cliente = nomeExibido(m.cliente);
                return {
                  id: m.id,
                  atributos: { "data-linha-medicao": m.id }, href: `/financeiro/faturas/${m.id}`,
                  titulos: { cliente },
                  celulas: {
                    sel: massa ? <CheckboxLinha id={m.id} rotulo={numeroFatura(m.numero)} /> : null,
                    numero: <Link prefetch={false} href={`/financeiro/faturas/${m.id}`} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{numeroFatura(m.numero)}</Link>,
                    cliente: (
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarCliente nome={cliente} logoUrl={m.cliente.logo} size={24} />
                        <span className={cn(PLANILHA.nome, "truncate")}>{cliente}</span>
                      </div>
                    ),
                    tipo: (() => {
                      const o = obras.get(m.id);
                      const tipo = <span className={PLANILHA.apagado}>{m.avulsa ? "Fatura avulsa" : LABELS_TIPO_MEDICAO[m.tipo]}</span>;
                      if (!o) return tipo;
                      return <span className="inline-flex flex-col">{tipo}{verObras
                        ? <Link prefetch={false} href={o.href} className="text-xs text-acento hover:underline font-medium" data-obra-medicao={o.numero}>Obra {o.numero}</Link>
                        : <span className="text-xs text-ink-muted" data-obra-medicao={o.numero}>Obra {o.numero}</span>}</span>;
                    })(),
                    referencia: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{m.mes ? `${nomeMes(m.mes)}/${m.ano}` : "—"}</span>,
                    status: <span className="inline-flex flex-wrap items-center gap-1"><span className={CLASSE_STATUS_MEDICAO[m.status]}>{situacao(m)}</span>{etiqueta(m)}</span>,
                    valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor>{valorSemMoeda(Number(m.valorLiquido))}</span>,
                    criado: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(m.criadoEm)}</span>,
                  },
                };
              })}
            />
          )}
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40">
          <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="faturas" />
        </div>
      </div>
      </PainelDaLista>
    </div>
    </ListaUrl>
    <BarraAcoesMassa />
    </SelecaoMassaProvider>
  );
}
