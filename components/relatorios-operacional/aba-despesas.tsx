"use client";

import Link from "next/link";
import { Building2, FileText, HandCoins, Hourglass, Receipt } from "lucide-react";
import type { ParamsUrl } from "@/lib/listagem";
import { cn, formatarMoeda } from "@/lib/utils";
import { hrefLista, type ListaDespesa } from "@/lib/relatorios-operacional/abas";
import type { GrupoDespesas, PainelDespesasNaTela } from "@/lib/relatorios-operacional/despesas-server";
import { BarrasDistribuicao, Bloco, CartaoNumero } from "./pecas";
import { orcamentosTexto } from "./aba-orcamentos";

const despesasTexto = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "despesa" : "despesas"}`;

/** A ordem e as cores do Field: total, em orçamentos (acento), pendente (atenção), reembolsado (verde) e o que é só do Frivo */
const COMO_NO_FIELD = "[&>*]:order-2 [&>[data-cartao=des-total]]:order-none [&>[data-cartao=orc-despesas]]:order-1 [&>[data-cartao=orc-despesas]_[data-valor]]:text-acento [&>[data-cartao=des-pendentes]_[data-valor]]:text-atencao-texto [&>[data-cartao=des-reembolsadas]_[data-valor]]:text-ok-texto";

/** Em reais: só chega aqui para quem vê o Financeiro (lib/relatorios-operacional/acesso) */
export function AbaDespesas({ painel, sp }: { painel: PainelDespesasNaTela; sp: ParamsUrl }) {
  const href = (lista: ListaDespesa, r: { cat?: string; colab?: string } = {}) => hrefLista("despesas", sp, { lista, ...r });
  const { total, pendentes, reembolsadas, empresa, orcamentos, aguardando } = painel;
  const grupo = (id: string, titulo: string, itens: GrupoDespesas[], recorte: "cat" | "colab") => (
    <Bloco id={id} titulo={titulo} sub={despesasTexto(total.quantas)} href={href("des-total")}>
      {itens.length === 0 ? <p className="py-14 text-center text-sm text-ink-muted">Nenhuma despesa no período.</p> : (
        <div className="max-h-80 overflow-y-auto pr-1">
          <BarrasDistribuicao rotulo={titulo} total={total.valor} formatar={formatarMoeda} itens={itens.map((g) => ({ id: g.id, nome: g.nome, texto: g.nome, quantas: g.valor, href: href("des-total", { [recorte]: g.id }) }))} />
        </div>
      )}
    </Bloco>
  );
  return (
    <div className="space-y-3">
      <div className={cn("grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3", COMO_NO_FIELD)} data-cartoes-relatorio>
        <CartaoNumero id="des-total" rotulo="Total do período" valor={formatarMoeda(total.valor)} sub={despesasTexto(total.quantas)} icone={Receipt} href={href("des-total")} dica="As despesas de campo, sem as recusadas. É a soma das reembolsadas, das pendentes e das pagas pela empresa." />
        <CartaoNumero id="des-pendentes" rotulo="Pendente de reembolso" valor={formatarMoeda(pendentes.valor)} sub={despesasTexto(pendentes.quantas)} icone={Hourglass} href={href("des-pendentes")} dica="Pagas pelo colaborador e ainda não reembolsadas, também as que esperam aprovação." />
        <CartaoNumero id="des-reembolsadas" rotulo="Reembolsado" valor={formatarMoeda(reembolsadas.valor)} sub={despesasTexto(reembolsadas.quantas)} icone={HandCoins} href={href("des-reembolsadas")} dica="Pagas pelo colaborador, com a conta do reembolso já paga." />
        <CartaoNumero id="des-empresa" rotulo="Pago pela empresa" valor={formatarMoeda(empresa.valor)} sub={despesasTexto(empresa.quantas)} icone={Building2} href={href("des-empresa")} dica="Em dinheiro ou cartão da empresa: não há reembolso." />
        {orcamentos && (
          <CartaoNumero id="orc-despesas" rotulo="Total em orçamentos" valor={formatarMoeda(orcamentos.valor)} sub={orcamentosTexto(orcamentos.quantos)} icone={FileText} href={hrefLista("despesas", sp, { lista: "orc-despesas" })} dica="As despesas cobradas nos orçamentos aprovados no período. Não entram no total do período." />
        )}
      </div>
      {aguardando > 0 && (
        <Link href={href("des-aprovar")} prefetch={false} className="inline-block text-sm font-medium text-acento hover:underline tabular-nums" data-a-aprovar>
          {`${despesasTexto(aguardando)} aguardando aprovação`}
        </Link>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 items-start">
        {grupo("despesas-tipo", "Despesas por tipo", painel.porTipo, "cat")}
        {grupo("despesas-colaborador", "Despesas por colaborador", painel.porColaborador, "colab")}
      </div>
    </div>
  );
}
