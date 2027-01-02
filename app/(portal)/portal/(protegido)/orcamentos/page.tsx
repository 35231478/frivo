import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, locaisDoPortal } from "@/lib/portal-server";
import { modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";
import { orcamentosDoHistorico } from "@/lib/portal/orcamento-local-server";
import { GRUPOS_HISTORICO, historicoDeOrcamentos } from "@/lib/portal/orcamentos-portal";
import { PortalSecao, PortalTitulo } from "@/components/portal/portal-ui";
import { FiltroLocalPortal } from "@/components/portal/filtro-local-portal";
import { PortalDesligado } from "@/components/portal/portal-desligado";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { StatusPill } from "@/components/ui/status-pill";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { cobrancasDosOrcamentos, contatoVePagamento, type CobrancasDoOrcamento } from "@/lib/orcamentos/pagamento-publico-server";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Portal · Orçamentos" };
export const dynamic = "force-dynamic";


/**
 * PC2-14: a aba Orçamentos do portal, com o histórico em três grupos (Enviados, Aprovados e Recusados). Cada linha abre
 * o documento do orçamento, onde o enviado se responde. A mesma regra de quem vê do "Para aprovar ou assinar"
 * (orcamentosDoHistorico): sem ver valores, só os endereçados ao contato; o Usuário de local, só os dos locais dele e
 * só com "Aprovar orçamento do local" ligado. Com dois locais ou mais, o filtro de local.
 */
export default async function PortalOrcamentos(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePortalSession();
  const modulos = await modulosDoPortal(user.empresaId);
  if (!modulos.orcamentos) return <PortalDesligado secao />;
  const verValores = !!permissoesComModulos(user.permissoes, modulos).verValores;
  const where = await orcamentosDoHistorico(user, verValores);
  if (!where) return <SemAcesso />;
  // O filtro de local: só um local ativo do próprio cliente (e, no Usuário de local, dos locais dele) vale
  const locais = await locaisDoPortal(user, { soAtivos: true });
  const pedido = (await props?.searchParams)?.local;
  const local = typeof pedido === "string" && locais.some((l) => l.id === pedido) ? pedido : undefined;

  const orcamentos = await prisma.orcamento.findMany({
    where: { AND: [where, local ? { unidadeId: local } : {}] },
    select: {
      id: true, codigo: true, nome: true, tipo: true, status: true, totalGeral: true, valorMensal: true, validadeEm: true, tokenPublico: true,
      enviadoEm: true, visualizadoEm: true, assinadoEm: true, assinadoPor: true, recusadoEm: true, recusadoPor: true, recusaMotivo: true,
      criadoEm: true, unidade: { select: { nome: true } },
    },
    orderBy: { atualizadoEm: "desc" },
  });
  const grupos = historicoDeOrcamentos(orcamentos);
  // O pagamento do aprovado (o mesmo quadro da página do orçamento): o que vence primeiro, ou o que já foi pago
  const pagamentos = await contatoVePagamento(user.empresaId, user) ? await cobrancasDosOrcamentos(user.empresaId, grupos.aprovados.map((o) => o.id)) : null;
  const total = GRUPOS_HISTORICO.reduce((t, g) => t + grupos[g.id].length, 0);

  return (
    <div className="space-y-6">
      <PortalTitulo titulo="Orçamentos" acoes={<FiltroLocalPortal locais={locais} valor={local ?? ""} />} />
      {total === 0 ? (
        <div className="bg-white rounded-card border border-surface-border shadow-card" data-orcamentos-vazio>
          {local ? <SemResultado frase="Nenhum orçamento neste local." /> : <PrimeiraVez icone={FileText} frase="Nenhum orçamento." texto="O orçamento enviado aparece aqui, para aprovar ou recusar." />}
        </div>
      ) : GRUPOS_HISTORICO.filter((g) => grupos[g.id].length > 0).map((g) => (
        <PortalSecao key={g.id} titulo={g.titulo} apoio={grupos[g.id].length} corpo="lista" data-grupo-orcamentos={g.id}>
          <ul data-lista-orcamentos>
            {grupos[g.id].map((o) => (
              <li key={o.id} className="border-b border-surface-linha last:border-0">
                {/* No celular a linha quebra (o código, o nome e a data inteiros) e o valor e a situação vão embaixo */}
                <a href={o.href} target="_blank" rel="noopener noreferrer" data-orcamento-portal={o.id}
                  className="flex flex-col gap-1.5 px-5 py-3 hover:bg-surface-page transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink break-words">{o.rotulo} <span className="font-normal text-ink-muted">· {o.nome}</span></p>
                    <p className="text-xs text-ink-muted mt-0.5 break-words">{[o.apoio, o.local, o.motivo && `Motivo: ${o.motivo}`].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-sm">
                    {verValores && <span className="font-semibold text-ink tabular-nums">{formatarMoeda(o.valor)}</span>}
                    <StatusPill tom={o.situacao.tom} tamanho="sm">{o.situacao.texto}</StatusPill>
                  </div>
                </a>
                <PagamentoDaLinha cobrancas={pagamentos?.get(o.id)} href={`${o.href}#pagamento`} verValores={verValores} />
              </li>
            ))}
          </ul>
        </PortalSecao>
      ))}
    </div>
  );
}

/** Embaixo do orçamento aprovado: a cobrança em aberto com o Pagar (abre o quadro Pagamento) ou a última paga */
function PagamentoDaLinha({ cobrancas, href, verValores }: { cobrancas?: CobrancasDoOrcamento; href: string; verValores: boolean }) {
  const atual = cobrancas?.atual, paga = cobrancas?.pagas.at(-1);
  if (!atual && !paga) return null;
  const quanto = (v: number) => (verValores ? ` de ${formatarMoeda(v)}` : "");
  return (
    <div className="-mt-1 flex items-center justify-between gap-3 px-5 pb-3 text-sm" data-pagamento-portal={atual ? "aberta" : "paga"}>
      <p className="min-w-0 text-ink-muted tabular-nums">
        {atual ? <>{atual.rotulo}{quanto(atual.valor)}{atual.vencimento && ` · ${atual.vencida ? "venceu" : "vence"} em ${formatarData(atual.vencimento)}`}</>
          : <>{paga!.rotulo}{quanto(paga!.valor)} · Pago{paga!.em ? ` em ${formatarData(paga!.em)}` : ""}</>}
      </p>
      {atual && <a href={href} target="_blank" rel="noopener noreferrer" className="btn-secondary shrink-0 min-h-[44px] sm:min-h-0" data-pagar-orcamento>Pagar</a>}
    </div>
  );
}
