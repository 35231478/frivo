"use client";

import { CircleCheck, CircleX, Package, Wrench } from "lucide-react";
import type { ParamsUrl } from "@/lib/listagem";
import { formatarMoeda } from "@/lib/utils";
import { hrefLista, type ListaOrcamento } from "@/lib/relatorios-operacional/abas";
import type { PainelOrcamentos } from "@/lib/relatorios-operacional/orcamentos-server";
import { Bloco, CartaoNumero } from "./pecas";
import { GraficoPontos } from "./grafico-pontos";
import { COR_CARTAO } from "./cores";

export const orcamentosTexto = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "orçamento" : "orçamentos"}`;

/** O dinheiro dos orçamentos respondidos no período. Só chega aqui para quem vê orçamentos (lib/relatorios-operacional/acesso). */
export function AbaOrcamentos({ painel, sp }: { painel: PainelOrcamentos; sp: ParamsUrl }) {
  const href = (lista: ListaOrcamento, em?: string) => hrefLista("orcamentos", sp, { lista, em });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3" data-cartoes-relatorio>
        <CartaoNumero id="aprovados" rotulo="Total aprovado" valor={formatarMoeda(painel.aprovados.valor)} sub={orcamentosTexto(painel.aprovados.quantos)} icone={CircleCheck} cor={COR_CARTAO.bom} href={href("orc-aprovados")}
          dica="Os aprovados e os convertidos, pelo dia da aprovação. Soma os serviços, os produtos e as despesas do orçamento. A Situação dos orçamentos conta pela data de criação." />
        <CartaoNumero id="recusados" rotulo="Total recusado" valor={formatarMoeda(painel.recusados.valor)} sub={orcamentosTexto(painel.recusados.quantos)} icone={CircleX} cor={COR_CARTAO.ruim} href={href("orc-recusados")} dica="Pelo dia da recusa." />
        <CartaoNumero id="produtos" rotulo="Produtos vendidos" valor={formatarMoeda(painel.produtos.valor)} sub={orcamentosTexto(painel.produtos.quantos)} icone={Package} cor={COR_CARTAO.neutro} href={href("orc-produtos")} dica="Os produtos dos orçamentos aprovados, com o desconto." />
        <CartaoNumero id="servicos" rotulo="Serviços vendidos" valor={formatarMoeda(painel.servicos.valor)} sub={orcamentosTexto(painel.servicos.quantos)} icone={Wrench} cor={COR_CARTAO.outro} href={href("orc-servicos")} dica="Os serviços dos orçamentos aprovados, com o desconto e o ISS." />
      </div>
      <Bloco id="orcamentos-tempo" titulo="Orçamentos ao longo do tempo" sub={painel.serieAprovados.porMes ? "Em reais, por mês" : "Em reais, por dia"}>
        <GraficoPontos serie={painel.serieAprovados} tipo="barras" reais nome="Aprovados" formatar={formatarMoeda} hrefDe={(em) => href("orc-aprovados", em)}
          segunda={{ serie: painel.serieRecusados, nome: "Recusados", hrefDe: (em) => href("orc-recusados", em) }} />
      </Bloco>
    </div>
  );
}
