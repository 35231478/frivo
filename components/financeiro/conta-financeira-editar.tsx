"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, ChevronDown, Scale, Trash2 } from "lucide-react";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import {
  ehTipoConta, ROTULO_BANDEIRA, ROTULO_MODALIDADE, ROTULO_TIPO, rotuloNome, saldoInicialParaAcertar,
  type Bandeira, type Modalidade,
} from "@/lib/financeiro/contas-financeiras";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { toast } from "@/components/ui/avisos";
import { EditorContaFinanceira, type ContaParaCartao } from "@/components/cadastros/editores/editor-conta-financeira";
import type { ItemCadastroTela } from "@/components/cadastros/cadastro-padrao";
import { excluirContaFinanceira, mudarAtivoConta } from "@/components/financeiro/excluir-conta-financeira";
import { LogoBanco } from "@/components/financeiro/logo-banco";
import { RodapeTelaCheia, TelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";

/** A conta (lib/financeiro/contas-financeiras-server › ContaFinanceiraTela, como item do cadastro) */
export type ContaParaEditar = ItemCadastroTela & {
  tipo: string | null; modalidade: string | null; codigoBanco?: string | null; bancoNome: string; agencia: string | null; conta: string | null;
  saldoInicial: number | null; saldoInicialEm: string | null; saldo: number;
  cartaoFinal: string | null; cartaoBandeira: string | null; contaPagamentoId: string | null;
  diaFechamento: number | null; diaVencimento: number | null;
};

export interface ContaFinanceiraEditarProps {
  conta: ContaParaEditar;
  contas: ContaParaCartao[];
  /** Abrir o extrato e a conciliação da conta (Fluxo de caixa) */
  podeVerDetalhe: boolean;
  hoje: string;
}

const LISTA = "/financeiro/contas-financeiras";

/**
 * A página da conta (docs/financeiro/paridade-demais-telas.md, Parte 3), o "Editar" da lista no Conta Azul: o tipo e
 * o nome em cima, Ações ▾ (Editar saldo da conta, Excluir conta) e Voltar; os cartões "Informações da conta" e "Saldo
 * inicial", cada um com o seu Editar, que abre a gaveta do cadastro no passo dele. O que só o Frivo tem fica no lugar
 * natural: agência e conta no cartão de informações, o saldo de hoje no de saldo e o atalho para o extrato da conta.
 */
export function ContaFinanceiraEditar({ conta, contas, podeVerDetalhe, hoje }: ContaFinanceiraEditarProps) {
  const router = useRouter();
  const [editando, setEditando] = useState<null | "dados" | "saldo">(null);
  const [acertando, setAcertando] = useState(false);
  const tipo = ehTipoConta(conta.tipo) ? conta.tipo : null;
  const cartao = tipo === "CARTAO_CREDITO";
  const nomeConta = (id: string | null) => contas.find((c) => c.id === id)?.nome ?? "—";

  async function excluir() {
    const r = await excluirContaFinanceira(conta);
    if (r === "excluida") router.push(LISTA);
    else if (r === "inativada") router.refresh();
  }
  async function reativar() {
    if (await mudarAtivoConta(conta, true)) router.refresh();
  }

  const linhas: [string, ReactNode][] = [
    ["Tipo de conta", tipo ? ROTULO_TIPO[tipo] : "—"],
    [rotuloNome(tipo), conta.nome],
    ...(cartao
      ? [
        ["Final do cartão", conta.cartaoFinal ? `•••• ${conta.cartaoFinal}` : "—"],
        ["Bandeira", conta.cartaoBandeira ? ROTULO_BANDEIRA[conta.cartaoBandeira as Bandeira] ?? conta.cartaoBandeira : "—"],
        ["Conta de pagamento da fatura", nomeConta(conta.contaPagamentoId)],
        ["Fechamento e vencimento", conta.diaFechamento && conta.diaVencimento ? `Dia ${conta.diaFechamento} e dia ${conta.diaVencimento}` : "—"],
      ] as [string, ReactNode][]
      : [
        ["Banco", conta.bancoNome || "Não é conta em banco"],
        ...(conta.agencia || conta.conta ? [["Agência e conta", [conta.agencia, conta.conta].filter(Boolean).join(" · ")]] as [string, ReactNode][] : []),
        ["Modalidade", conta.modalidade ? ROTULO_MODALIDADE[conta.modalidade as Modalidade] ?? conta.modalidade : "—"],
      ] as [string, ReactNode][]),
  ];

  // Em tela cheia, como no Conta Azul (components/ui/tela-cheia.tsx): o nome na barra do título, com o tipo e o banco
  // ao lado e Ações ▾ à direita; o X, o Voltar (no rodapé fixo) e o Esc voltam para onde a pessoa estava
  return (
    <TelaCheia titulo={conta.nome} lista={LISTA} dados={{ "data-pagina-conta": conta.id }}
      aoLadoDoTitulo={<>
        <LogoBanco codigoBanco={conta.codigoBanco} banco={conta.bancoNome} semBanco={tipo === "CAIXINHA" ? "Caixinha, sem banco" : "Sem banco"} />
        <span data-tipo-conta>{tipo ? ROTULO_TIPO[tipo] : "Conta financeira"}{conta.ativo ? "" : " · inativa"}</span>
      </>}
      acoes={
        <MenuAcoes rotulo="Ações" largura="w-60" dadosGatilho={{ "data-acoes-conta": "pagina" }}
          classeGatilho="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink hover:bg-surface-alt transition-colors"
          gatilho={<>Ações <ChevronDown className="w-4 h-4" /></>}>
          {(fechar) => (
            <>
              <ItemMenu id="editar-saldo-conta" icone={Scale} onClick={() => { fechar(); setAcertando(true); }}>Editar saldo da conta</ItemMenu>
              {conta.ativo
                ? <ItemMenu id="excluir-conta" icone={Trash2} perigo onClick={() => { fechar(); void excluir(); }}>Excluir conta</ItemMenu>
                : <ItemMenu id="reativar-conta" icone={CheckCircle2} onClick={() => { fechar(); void reativar(); }}>Reativar conta</ItemMenu>}
            </>
          )}
        </MenuAcoes>
      }>
    <div className="space-y-4">
      <RodapeTelaCheia>
        <VoltarDaTela />
      </RodapeTelaCheia>

      <div className="grid gap-4 md:grid-cols-2 items-start">
        <Cartao titulo="Informações da conta" completo={!!tipo} botao="Editar informações" aoEditar={() => setEditando("dados")} dados="informacoes">
          <dl className="space-y-3">
            {linhas.map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt className="text-xs font-semibold text-ink-muted">{rotulo}</dt>
                <dd className="text-sm text-ink">{valor}</dd>
              </div>
            ))}
          </dl>
        </Cartao>

        <Cartao titulo="Saldo inicial" completo={conta.saldoInicialEm != null} botao="Editar saldo inicial" aoEditar={() => setEditando("saldo")} dados="saldo">
          <p className="text-sm text-ink-muted">
            O saldo da conta antes do primeiro lançamento no Frivo; deixa o saldo igual ao do banco.
          </p>
          <dl className="space-y-3">
            <div>
              <dt className="text-xs font-semibold text-ink-muted">Saldo inicial</dt>
              <dd className="text-sm font-semibold text-ink tabular-nums" data-saldo-inicial>{conta.saldoInicial == null ? "—" : formatarMoeda(conta.saldoInicial)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-ink-muted">Data do saldo</dt>
              <dd className="text-sm text-ink tabular-nums">{conta.saldoInicialEm ? formatarData(conta.saldoInicialEm) : "—"}</dd>
            </div>
            <div className="pt-3 border-t border-surface-border">
              <dt className="text-xs font-semibold text-ink-muted">Saldo de hoje no Frivo</dt>
              <dd className={cn("text-sm font-semibold tabular-nums", conta.saldo < 0 ? "text-atrasado" : "text-ink")} data-saldo-hoje>{formatarMoeda(conta.saldo)}</dd>
            </div>
          </dl>
          {podeVerDetalhe && (
            <Link href={`${LISTA}/${encodeURIComponent(conta.id)}`} className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline" data-ver-extrato>
              Ver movimentações e conciliação <ArrowRight className="w-4 h-4" aria-hidden />
            </Link>
          )}
        </Cartao>
      </div>

      <EditorContaFinanceira
        aberto={editando !== null} item={conta} foco={editando === "saldo" ? "saldo" : undefined}
        onFechar={() => setEditando(null)}
        onSalvo={() => { toast("Conta salva."); setEditando(null); router.refresh(); }}
        aoMudarFora={() => router.refresh()}
        contas={contas} hoje={hoje}
      />
      <AcertarSaldo aberto={acertando} conta={conta} onFechar={() => setAcertando(false)}
        aoInformarInicial={() => { setAcertando(false); setEditando("saldo"); }}
        onSalvo={() => { setAcertando(false); router.refresh(); }} />
    </div>
    </TelaCheia>
  );
}

/** O Voltar do rodapé fixo: o mesmo que o X */
function VoltarDaTela() {
  const telaCheia = useTelaCheia();
  return <Button type="button" variant="secondary" onClick={() => telaCheia?.voltar()} data-voltar-lista>Voltar</Button>;
}

function Cartao({ titulo, completo, botao, aoEditar, dados, children }: {
  titulo: string; completo: boolean; botao: string; aoEditar: () => void; dados: string; children: ReactNode;
}) {
  return (
    <section className="card flex flex-col" data-cartao-conta={dados}>
      <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-surface-border">
        <h2 className="text-base font-semibold text-ink">{titulo}</h2>
        {completo && <CheckCircle2 className="w-5 h-5 text-success-600" aria-label="Preenchido" />}
      </header>
      <div className="p-4 space-y-4 flex-1">{children}</div>
      <footer className="px-4 py-3 border-t border-surface-border flex justify-center">
        <Button variant="secondary" onClick={aoEditar} data-editar-cartao={dados}>{botao}</Button>
      </footer>
    </section>
  );
}

/**
 * Editar saldo da conta (pergunta 1): o saldo de hoje no banco; o Frivo acerta o saldo inicial pela diferença e
 * mostra o saldo inicial novo antes de salvar. Nenhum lançamento é criado. Sem a data do saldo inicial, pede ele antes.
 */
function AcertarSaldo({ aberto, conta, onFechar, onSalvo, aoInformarInicial }: {
  aberto: boolean; conta: ContaParaEditar; onFechar: () => void; onSalvo: () => void; aoInformarInicial: () => void;
}) {
  const [saldoHoje, setSaldoHoje] = useState<number | null>(null);
  const [salvando, setSalvando] = useState(false);
  const novo = saldoHoje == null ? null : saldoInicialParaAcertar(conta, saldoHoje);
  const fechar = () => { setSaldoHoje(null); onFechar(); };

  async function salvar() {
    if (novo == null || !conta.saldoInicialEm) return;
    setSalvando(true);
    const res = await fetch(`/api/cadastros/contas-bancarias/${encodeURIComponent(conta.id)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ saldoInicial: novo, saldoInicialEm: conta.saldoInicialEm.slice(0, 10) }),
    }).catch(() => null);
    setSalvando(false);
    if (!res?.ok) { toast((await res?.json().catch(() => null))?.erro ?? "Não foi possível acertar o saldo. Tente de novo.", "erro"); return; }
    toast("Saldo da conta acertado.");
    setSaldoHoje(null);
    onSalvo();
  }

  return (
    <Modal aberto={aberto} onFechar={fechar} titulo="Editar saldo da conta">
      {!conta.saldoInicialEm ? (
        <div className="space-y-4" data-sem-saldo-inicial>
          <p className="text-sm text-ink">Para acertar o saldo, informe antes o saldo inicial da conta e a data dele.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={fechar}>Cancelar</Button>
            <Button onClick={aoInformarInicial}>Informar saldo inicial</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4" data-acertar-saldo>
          <p className="text-sm text-ink-muted">
            Saldo de hoje no Frivo: <b className="text-ink tabular-nums">{formatarMoeda(conta.saldo)}</b>
          </p>
          <FormField label="Saldo de hoje no banco" required>
            <InputDinheiro valor={saldoHoje} onChange={setSaldoHoje} aria-label="Saldo de hoje no banco" data-campo="saldoHoje" />
          </FormField>
          {novo != null && (
            <p className="text-sm text-ink rounded-lg bg-surface-alt px-3 py-2" data-saldo-inicial-novo>
              O saldo inicial de {formatarData(conta.saldoInicialEm)} passa de <b className="tabular-nums">{formatarMoeda(conta.saldoInicial ?? 0)}</b> para{" "}
              <b className="tabular-nums">{formatarMoeda(novo)}</b>. Nenhum lançamento é criado.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={fechar}>Cancelar</Button>
            <Button onClick={() => void salvar()} disabled={novo == null || salvando} data-salvar-saldo>Salvar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
