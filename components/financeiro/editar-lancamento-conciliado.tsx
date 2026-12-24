"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Copy, Eye, Info, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { ErroAoCarregar } from "@/components/ui/sem-dado-cliente";
import { AnexosDaConta } from "@/components/financeiro/lancamento/bloco-anexos";
import { InformacoesDoLancamento, RateioDoLancamento, type DadosDoLancamento } from "@/components/financeiro/detalhe/blocos-informar";
import { dadosDoLancamento as dadosDaDespesa } from "@/components/financeiro/detalhe/detalhe-conta-pagar";
import { dadosDoLancamento as dadosDaReceita, type DetalheConta } from "@/components/financeiro/detalhe/detalhe-conta-receber";
import { Bloco, PainelDetalhe, Recolhivel } from "@/components/financeiro/detalhe/painel-detalhe";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SEM_PERMISSAO_CONCILIAR } from "@/lib/financeiro/conciliacao-permissao";
import type { DetalhePagar } from "@/lib/financeiro/conta-pagar-detalhe-server";
import type { PreviaDesfazer } from "@/lib/financeiro/conciliacao-desfazer";
import { totalDoRecebimento, type Encargos } from "@/lib/financeiro/detalhe-lancamento";
import { alvoDaLinha } from "@/lib/financeiro/extrato-acoes";
import { MSG_CONCILIADO } from "@/lib/financeiro/lancamento-conciliado";
import { chaveDiaCivil } from "@/lib/fuso";
import { formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

export interface LancamentoConciliado {
  lista: "receber" | "pagar";
  /** A conta (receita ou despesa) por trás da linha */
  id: string;
  numero: string;
  descricao: string;
  /** A linha do extrato ("r-" ou "p-" e o id da baixa conciliada) */
  linhaId: string;
}

/** A baixa conciliada, no formato dos campos do Informar pagamento: o valor que abateu a conta e os encargos à parte */
interface Baixa extends Encargos { valor: number; data: string; forma: string | null; conta: string | null }
interface Carregado { lancamento: DadosDoLancamento; baixa: Baixa | null; observacao: string | null }

const ROTULOS = {
  receber: { titulo: "Editar recebimento", secao: "Informações do recebimento", data: "Data do recebimento", forma: "Forma de recebimento", valor: "Valor recebido", total: "Total Recebido", rota: "/api/contas-receber" },
  pagar: { titulo: "Editar pagamento", secao: "Informações do pagamento", data: "Data do pagamento", forma: "Forma de pagamento", valor: "Valor pago", total: "Total Pago", rota: "/api/contas-pagar" },
} as const;
const GATILHO_RODAPE = "inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-lg text-sm font-semibold bg-white border border-surface-border text-ink hover:bg-surface-alt whitespace-nowrap";
const BOTAO_SECAO = "inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-acento hover:bg-acento-hover";
const reais = (n: number) => Math.round(n * 100) / 100;

/** O detalhe da conta (o mesmo do painel) e, dele, a baixa desta linha do extrato */
async function carregarConta(l: LancamentoConciliado): Promise<Carregado> {
  const r = await fetch(l.lista === "pagar" ? `/api/contas-pagar/${l.id}/detalhe` : `/api/contas-receber/${l.id}`);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(j?.erro ?? "Não foi possível carregar. Tente de novo.");
  const baixaId = alvoDaLinha(l.linhaId)?.id;
  if (l.lista === "pagar") {
    const d = j as DetalhePagar, p = d.pagamentos?.find((x) => x.id === baixaId);
    return {
      lancamento: { ...dadosDaDespesa(d, false), soDescricao: true }, observacao: d.observacao,
      // No pagar, o valor gravado é o dinheiro que saiu, com os juros e sem o desconto
      baixa: p ? { valor: reais(p.valor - p.jurosMulta + p.desconto), juros: reais(p.jurosMulta - p.multa), multa: p.multa, desconto: p.desconto, tarifa: 0, data: p.data, forma: p.formaPagamento, conta: p.conta } : null,
    };
  }
  const d = j as DetalheConta, p = d.recebimentos?.find((x) => x.id === baixaId);
  return {
    lancamento: { ...dadosDaReceita(d, false), soDescricao: true }, observacao: d.observacao,
    baixa: p ? {
      valor: p.valor, juros: reais((p.jurosMulta ?? 0) - (p.multa ?? 0)), multa: p.multa ?? 0, desconto: p.desconto ?? 0, tarifa: p.tarifa ?? 0,
      data: p.data, forma: p.formaPagamento, conta: p.contaBancaria,
    } : null,
  };
}

/**
 * Editar um lançamento CONCILIADO, como no Conta Azul: "Editar pagamento" (ou "Editar recebimento") em tela cheia, com o
 * aviso da conciliação e o botão Desfazer a conciliação, as informações do lançamento, a baixa com os campos travados, as
 * observações e os anexos. Só a descrição (o lápis) e os anexos mudam, e gravam na hora; o servidor confere a mesma regra
 * (lib/financeiro/lancamento-conciliado). Rodapé: Voltar | Outras ações.
 */
export function EditarLancamentoConciliado({ l, fundo, onFechar, onSalvo, onDesfazer, onDetalhes, onClonar }: {
  l: LancamentoConciliado;
  fundo?: string;
  onFechar: () => void;
  onSalvo: () => void;
  /** Abre a janela Desfazer conciliação (a mesma da linha) */
  onDesfazer: () => void;
  onDetalhes: () => void;
  onClonar: () => void;
}) {
  const R = ROTULOS[l.lista];
  // Conciliação PR5: desfazer pede Financeiro › Conciliar extrato
  const podeConc = usePermissoes().pode("financeiro", "conciliar");
  const [c, setC] = useState<Carregado | null>(null);
  const [erro, setErro] = useState("");
  const [banco, setBanco] = useState<PreviaDesfazer["linha"] | null>(null);
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(new Set());
  const alternar = (s: string) => setAbertas((x) => { const n = new Set(x); if (!n.delete(s)) n.add(s); return n; });

  const { lista, id, linhaId } = l;
  const carregar = useCallback(async () => {
    setErro("");
    try { setC(await carregarConta({ lista, id, linhaId, numero: "", descricao: "" })); } catch (e) { setErro(e instanceof Error && e.name === "Error" ? e.message : "Sem conexão. Tente de novo."); }
  }, [lista, id, linhaId]);
  useEffect(() => { void carregar(); }, [carregar]);
  // Com qual linha do banco: só enriquece o aviso (sem ela, fica a frase da regra)
  useEffect(() => {
    let vivo = true;
    fetch(`/api/financeiro/conciliacao/desfazer?movimento=${encodeURIComponent(linhaId)}`, { cache: "no-store" })
      .then(async (r) => { const j = r.ok ? ((await r.json()) as PreviaDesfazer) : null; if (vivo && j?.linha?.dia) setBanco(j.linha); }).catch(() => {});
    return () => { vivo = false; };
  }, [linhaId]);

  const b = c?.baixa;
  const dinheiro = (rotulo: string, valor: number) => <FormField label={rotulo}><InputDinheiro valor={valor} onChange={() => {}} disabled aria-label={rotulo} /></FormField>;
  return (
    <PainelDetalhe aberto onFechar={onFechar} titulo={R.titulo} documento={l.numero ? <span className="font-mono">{l.numero}</span> : undefined} fundo={fundo} dados={{ "data-editar-conciliado": l.id }}
      rodape={(
        <>
          <Button variant="secondary" onClick={onFechar} data-voltar-conciliado>Voltar</Button>
          <MenuAcoes rotulo="Outras ações" semIcones largura="min-w-64" classeGatilho={GATILHO_RODAPE} dadosGatilho={{ "data-outras-acoes": "" }} gatilho={<>Outras ações <ChevronDown className="w-4 h-4" /></>}>
            {(f) => (
              <>
                <ItemMenu id="ver-detalhes" icone={Eye} onClick={() => { f(); onDetalhes(); }}>Ver detalhes do lançamento</ItemMenu>
                <ItemMenu id="clonar-lancamento" icone={Copy} onClick={() => { f(); onClonar(); }}>Clonar lançamento</ItemMenu>
              </>
            )}
          </MenuAcoes>
        </>
      )}>
      <div role="status" className="rounded-lg border border-primary-300 border-l-4 border-l-acento bg-white px-4 py-3 text-sm text-ink flex items-start gap-3" data-aviso-conciliado>
        <Info className="w-5 h-5 mt-0.5 shrink-0 text-acento" aria-hidden />
        <div className="min-w-0 space-y-2">
          {banco && <p className="font-semibold break-words" data-linha-banco>Conciliado com o item “{banco.descricao}” de {formatarData(banco.dia)}, {formatarMoeda(Math.abs(banco.valor))}, do extrato de {banco.conta}.</p>}
          <p>{MSG_CONCILIADO}</p>
          <Button type="button" variant="secondary" size="sm" data-desfazer-no-editar disabled={!podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} onClick={onDesfazer}>
            <Unlink className="w-3.5 h-3.5" aria-hidden /> Desfazer a conciliação
          </Button>
        </div>
      </div>

      {erro ? <ErroAoCarregar oque="o lançamento" motivo={erro} onTentar={() => void carregar()} />
        : !c ? <p className="text-sm text-ink-muted" role="status">Carregando...</p> : (
          <>
            <InformacoesDoLancamento d={c.lancamento} onGravado={() => { void carregar(); onSalvo(); }} />
            {b && (
              <Bloco titulo={R.secao} dados={{ "data-bloco": "baixa-conciliada" }}>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-3">
                  {dinheiro("Valor da parcela", c.lancamento.valor)}
                  <FormField label={R.data}><InputData value={chaveDiaCivil(b.data)} onChange={() => {}} disabled aria-label={R.data} /></FormField>
                  <FormField label={R.forma}><Input value={b.forma ? LABELS_FORMA_PAGAMENTO[b.forma] ?? b.forma : "Não informada"} disabled readOnly aria-label={R.forma} /></FormField>
                  <FormField label="Conta"><Input value={b.conta ?? "—"} disabled readOnly aria-label="Conta" /></FormField>
                  {dinheiro(R.valor, b.valor)}
                  {dinheiro("Juros", b.juros)}
                  {dinheiro("Multa", b.multa)}
                  {dinheiro("Desconto", b.desconto)}
                  {l.lista === "receber" && dinheiro("Tarifa", b.tarifa)}
                </div>
                <div className="text-right" data-total-baixa>
                  <p className="text-xs font-semibold text-ink">{R.total}</p>
                  <p className="font-display text-2xl sm:text-3xl font-semibold text-ink tabular-nums">{formatarMoeda(totalDoRecebimento(b.valor, b))}</p>
                </div>
              </Bloco>
            )}
            <Recolhivel titulo="Observações" aberto={abertas.has("obs")} onAlternar={() => alternar("obs")} dados={{ "data-secao": "observacoes" }}>
              <p className="text-sm text-ink whitespace-pre-wrap">{c.observacao || "Nenhuma observação."}</p>
            </Recolhivel>
            <Recolhivel titulo="Anexos" aberto={abertas.has("anexos")} onAlternar={() => alternar("anexos")} dados={{ "data-secao": "anexos" }}
              acao={!abertas.has("anexos") ? <button type="button" onClick={() => alternar("anexos")} className={BOTAO_SECAO} data-inserir-anexos>Inserir anexos</button> : undefined}>
              <div data-anexos-conciliado><AnexosDaConta contaId={l.id} rota={R.rota} /></div>
            </Recolhivel>
            <RateioDoLancamento d={c.lancamento} />
          </>
        )}
    </PainelDetalhe>
  );
}
