"use client";

import { toast } from "@/components/ui/avisos";
import { useCallback, useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatarMoeda, formatarData, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { DollarSign, History, Pencil, Ban, Upload, Eye, Repeat, Paperclip, Undo2 } from "lucide-react";
import { ROTULO_JUROS_MULTA, jurosMultaDoPagamento, motivoNaoEstornarPagamento, motivoTextoInvalido, textoDoEstorno } from "@/lib/financeiro/pagamento-pagar";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { chaveHojeBR } from "@/lib/fuso";
import { InputData } from "@/components/ui/input-data";
import { Dica } from "@/components/ui/dica";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { CancelarComAlcance, TornarRecorrente } from "@/components/financeiro/recorrencia-da-conta";
import { CampoMotivoCancelamento } from "@/components/financeiro/campo-motivo-cancelamento";
import { motivoPedidoInvalido } from "@/lib/financeiro/acoes-lote";

interface Conta {
  id: string; numero: string; fornecedor: string;
  valorTotal: number; valorPago: number; saldoRestante: number; status: string;
  /** Conta de despesa recorrente: já faz parte de uma regra (não oferece "Tornar recorrente") */
  recorrenciaId?: string | null;
  descricao?: string;
  dataVencimento?: string | null;
}

/**
 * Ações de uma conta a pagar. `menu`: na lista, tudo num ⋮ único (o mesmo menu de Contas a Receber);
 * sem ele (detalhe da conta), os botões de ícone.
 */
export function ContaPagarAcoes({ conta, menu }: { conta: Conta; menu?: boolean }) {
  const router = useRouter();
  // Pagar, editar e cancelar mexem em dinheiro: só para quem tem Financeiro › fluxo de caixa
  // (a mesma permissão que o servidor exige nas rotas). Ver detalhes e histórico são leitura.
  const podeMexer = usePermissoes().pode("financeiro", "fluxoCaixa");
  const [modal, setModal] = useState<null | "pagar" | "historico" | "recorrente" | "cancelar" | "estornar">(null);
  const fechar = () => setModal(null);
  const finalizada = conta.status === "PAGO_TOTAL" || conta.status === "CANCELADO";
  // D10: estorno de pagamento, com a mesma permissão de pagar; também na conta quitada (é o caso mais comum)
  const podeEstornar = podeMexer && conta.valorPago > 0 && !motivoNaoEstornarPagamento(conta, {});

  // D12 (05/12): cancelar pede o motivo, que fica na conta. Conta que se repete: também até onde vai o cancelamento
  const cancelar = () => setModal("cancelar");

  return (
    <>
      {menu ? (
        <div className="flex items-center justify-end">
          <MenuAcoes rotulo={`Ações da conta ${conta.numero}`}>
            {(f) => (
              <>
                <ItemMenu icone={Eye} href={`/financeiro/contas-pagar/${conta.id}`} id="detalhes">Ver detalhes</ItemMenu>
                {podeMexer && !finalizada && <ItemMenu icone={DollarSign} onClick={() => { f(); setModal("pagar"); }} id="pagar">Registrar pagamento</ItemMenu>}
                <ItemMenu icone={History} onClick={() => { f(); setModal("historico"); }} id="historico">Histórico de pagamentos</ItemMenu>
                {podeEstornar && <ItemMenu icone={Undo2} onClick={() => { f(); setModal("estornar"); }} id="estornar">Estornar pagamento</ItemMenu>}
                {podeMexer && !finalizada && <ItemMenu icone={Pencil} href={`/financeiro/contas-pagar/${conta.id}/editar`} id="editar">Editar</ItemMenu>}
                {/* Despesa que se repete: a conta avulsa vira a primeira ocorrência (sem recriar nada) */}
                {podeMexer && !conta.recorrenciaId && conta.status !== "CANCELADO" && (
                  <ItemMenu icone={Repeat} onClick={() => { f(); setModal("recorrente"); }} id="tornar-recorrente">Repetir esta conta</ItemMenu>
                )}
                {/* Paga não cancela (o servidor também recusa): o dinheiro já saiu */}
                {podeMexer && !finalizada && (
                  <>
                    <SeparadorMenu />
                    <ItemMenu icone={Ban} onClick={() => { f(); cancelar(); }} perigo id="cancelar">Cancelar conta</ItemMenu>
                  </>
                )}
              </>
            )}
          </MenuAcoes>
        </div>
      ) : (
      <div className="flex items-center justify-end gap-0.5" data-acoes-conta>
        {podeMexer && !finalizada && (
          <button type="button" title="Registrar pagamento" aria-label="Registrar pagamento" onClick={() => setModal("pagar")} data-registrar-pagamento className="p-1.5 rounded text-ok-texto hover:bg-surface-alt"><DollarSign className="w-4 h-4" /></button>
        )}
        <button type="button" title="Histórico de pagamentos" aria-label="Histórico de pagamentos" onClick={() => setModal("historico")} data-historico-pagamentos className="p-1.5 rounded text-ink-muted hover:bg-surface-alt"><History className="w-4 h-4" /></button>
        {podeEstornar && (
          <button type="button" title="Estornar pagamento" aria-label="Estornar pagamento" onClick={() => setModal("estornar")} data-estornar-pagamento className="p-1.5 rounded text-ink-muted hover:bg-surface-alt"><Undo2 className="w-4 h-4" /></button>
        )}
        {podeMexer && !finalizada && (
          <Link href={`/financeiro/contas-pagar/${conta.id}/editar`} title="Editar" aria-label="Editar conta" data-editar-conta className="p-1.5 rounded text-primary-600 hover:bg-surface-alt"><Pencil className="w-4 h-4" /></Link>
        )}
        {podeMexer && !conta.recorrenciaId && conta.status !== "CANCELADO" && (
          <button type="button" title="Repetir esta conta" aria-label="Repetir esta conta" onClick={() => setModal("recorrente")} data-tornar-recorrente className="p-1.5 rounded text-ink-muted hover:bg-surface-alt"><Repeat className="w-4 h-4" /></button>
        )}
        {podeMexer && !finalizada && (
          <button type="button" title="Cancelar conta" aria-label="Cancelar conta" onClick={cancelar} data-cancelar-conta className="p-1.5 rounded text-atrasado hover:bg-atrasado-claro"><Ban className="w-4 h-4" /></button>
        )}
      </div>
      )}

      <Modal aberto={modal === "pagar"} onFechar={fechar} titulo={`Pagamento — ${conta.numero}`} tamanho="lg">
        <PagamentoParcial conta={conta} onPronto={() => { fechar(); router.refresh(); }} />
      </Modal>

      <Modal aberto={modal === "historico"} onFechar={fechar} titulo={`Histórico — ${conta.numero}`}>
        <Historico contaId={conta.id} />
      </Modal>

      <Modal aberto={modal === "estornar"} onFechar={fechar} titulo={`Estornar pagamento da conta ${conta.numero}`}>
        <EstornarPagamento conta={conta} onPronto={() => { fechar(); router.refresh(); }} onCancelar={fechar} />
      </Modal>

      <Modal aberto={modal === "recorrente"} onFechar={fechar} titulo={`Repetir a conta ${conta.numero}`} tamanho="lg">
        <TornarRecorrente
          conta={{ id: conta.id, numero: conta.numero, descricao: conta.descricao ?? "", valorTotal: conta.valorTotal, dataVencimento: conta.dataVencimento ?? null }}
          onPronto={() => { fechar(); router.refresh(); }} onCancelar={fechar} />
      </Modal>

      <Modal aberto={modal === "cancelar"} onFechar={fechar} titulo={`Cancelar — ${conta.numero}`}>
        {conta.recorrenciaId ? (
          <CancelarComAlcance conta={{ id: conta.id, numero: conta.numero, recorrenciaId: conta.recorrenciaId }}
            onPronto={() => { fechar(); router.refresh(); }} onCancelar={fechar} />
        ) : (
          <CancelarConta conta={conta} onPronto={() => { fechar(); router.refresh(); }} onCancelar={fechar} />
        )}
      </Modal>
    </>
  );
}

/** Cancelar a conta avulsa: pede o motivo (o servidor recusa sem ele) e nada é apagado */
function CancelarConta({ conta, onPronto, onCancelar }: { conta: Conta; onPronto: () => void; onCancelar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function confirmarCancelamento() {
    const invalido = motivoPedidoInvalido("cancelar", { motivo });
    if (invalido) { setErro(invalido); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch(`/api/contas-pagar/${conta.id}`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivo.trim() }),
      });
      // Servidor recusou (403, conta travada…): a tela NÃO muda, e o motivo aparece
      if (!res.ok) { const d = await res.json().catch(() => ({})); setErro(d.erro ?? "Não foi possível cancelar a conta."); return; }
      toast(`Conta ${conta.numero} cancelada.`);
      onPronto();
    } catch { setErro("Erro de conexão."); } finally { setSalvando(false); }
  }
  return (
    <div className="space-y-4" data-cancelar-conta-avulsa>
      {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-cancelar>{erro}</div>}
      {/* FIN-09b: só a pergunta; o que acontece fica na (i) */}
      <p className="text-sm text-ink">
        Cancelar a conta {conta.numero}?{" "}
        <Dica rotulo="Cancelar a conta" texto="A conta fica no histórico como cancelada. O que já foi pago não é desfeito." />
      </p>
      <CampoMotivoCancelamento valor={motivo} onChange={setMotivo} />
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={confirmarCancelamento} data-confirmar-cancelar><Ban className="w-4 h-4" /> Cancelar conta</Button>
      </div>
    </div>
  );
}

function PagamentoParcial({ conta, onPronto }: { conta: Conta; onPronto: () => void }) {
  const hoje = chaveHojeBR();
  const [valor, setValor] = useState(String(conta.saldoRestante));
  const [data, setData] = useState(hoje);
  const [forma, setForma] = useState("");
  const [banco, setBanco] = useState("");
  const [obs, setObs] = useState("");
  const [comprovante, setComprovante] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const valorNum = Number(valor) || 0;
  const saldoApos = Math.max(0, conta.saldoRestante - valorNum);
  // D11: o que passa do saldo entra como juros ou multa, soma ao total e quita a conta (com confirmação)
  const juros = jurosMultaDoPagamento(valorNum, conta.saldoRestante);
  const [confirmaJuros, setConfirmaJuros] = useState(false);
  const totalNovo = Math.round((conta.valorTotal + juros) * 100) / 100;

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { setErro("Comprovante muito grande (máx 3 MB)."); return; }
    const reader = new FileReader();
    reader.onload = () => setComprovante(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  }

  async function confirmar() {
    setErro("");
    if (valorNum <= 0) { setErro("Informe um valor válido."); return; }
    if (juros > 0 && !confirmaJuros) { setErro("Confirme a diferença como juros ou multa."); return; }
    setSalvando(true);
    try {
      const res = await fetch(`/api/contas-pagar/${conta.id}/pagamentos`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          valor: valorNum, dataPagamento: data, formaPagamento: forma || null, banco: banco || null, comprovante, observacao: obs || null,
          jurosMulta: juros > 0 ? juros : null,
        }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível registrar o pagamento."); return; }
      // Sucesso é toast (padrão da casa); o erro fica na tela, onde a pessoa está olhando
      const comJuros = `com ${formatarMoeda(juros)} de juros ou multa`;
      toast(juros > 0
        ? `Pagamento de ${formatarMoeda(valorNum)} registrado, ${comJuros}. Conta quitada.`
        : saldoApos > 0
        ? `Pagamento de ${formatarMoeda(valorNum)} registrado. Saldo de ${formatarMoeda(saldoApos)}.`
        : `Pagamento de ${formatarMoeda(valorNum)} registrado. Conta quitada.`);
      onPronto();
    } catch { setErro("Erro de conexão."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4">
      {erro && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>}

      <div className="grid grid-cols-3 gap-3">
        <div className="bg-surface-alt rounded-lg p-3 text-center"><p className="text-xs text-ink-muted">Valor total</p><p className="text-sm font-bold text-ink mt-1">{formatarMoeda(conta.valorTotal)}</p></div>
        <div className="bg-surface-alt rounded-lg p-3 text-center"><p className="text-xs text-ink-muted">Já pago</p><p className="text-sm font-bold text-success-700 mt-1">{formatarMoeda(conta.valorPago)}</p></div>
        <div className="bg-atencao-claro rounded-lg p-3 text-center"><p className="text-xs text-ink-muted">Após este pagamento</p><p className="text-sm font-bold text-atencao-texto mt-1">{formatarMoeda(saldoApos)}</p></div>
      </div>

      <FormGrid>
        <FormField label="Valor a pagar agora">
          <div className="flex gap-2">
            <Input type="number" step="0.01" value={valor} onChange={(e) => { setValor(e.target.value); setConfirmaJuros(false); }} className="flex-1" />
            <Button type="button" variant="secondary" onClick={() => { setValor(String(conta.saldoRestante)); setConfirmaJuros(false); }} className="shrink-0 text-xs px-2.5">Total</Button>
          </div>
        </FormField>
        <FormField label="Data do pagamento"><InputData value={data} onChange={(v) => setData(v)} /></FormField>
      </FormGrid>

      {juros > 0 && (
        <div className="bg-atencao-claro border border-atencao/20 rounded-lg px-3 py-2.5 space-y-1.5" data-juros-multa>
          <p className="text-sm font-semibold text-atencao-texto flex justify-between gap-3">
            <span>{ROTULO_JUROS_MULTA}</span><span className="tabular-nums" data-valor-juros>{formatarMoeda(juros)}</span>
          </p>
          <p className="text-xs text-ink">O valor passa do saldo. A diferença entra como juros ou multa e a conta fica quitada.</p>
          <p className="text-xs text-ink" data-total-novo>Total da conta: {formatarMoeda(conta.valorTotal)} passa a {formatarMoeda(totalNovo)}.</p>
          <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
            <input type="checkbox" className="mt-0.5 shrink-0" checked={confirmaJuros} onChange={(e) => setConfirmaJuros(e.target.checked)} data-confirmar-juros />
            Confirmo a diferença como juros ou multa.
          </label>
        </div>
      )}
      <FormGrid>
        <FormField label="Forma de pagamento">
          <Select value={forma} onChange={(e) => setForma(e.target.value)}>
            <option value="">Selecione…</option>
            {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </FormField>
        <FormField label="Banco utilizado"><Input value={banco} onChange={(e) => setBanco(e.target.value)} /></FormField>
      </FormGrid>
      <FormField label="Comprovante (opcional)">
        <input ref={fileRef} type="file" onChange={handleFile} className="hidden" />
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()} className="text-xs py-1.5 px-3"><Upload className="w-3.5 h-3.5" /> {comprovante ? "Trocar" : "Anexar"}</Button>
          {comprovante && <span className="text-xs text-success-600">Comprovante anexado</span>}
        </div>
      </FormField>
      <FormField label="Observação"><Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} /></FormField>

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onPronto}>Cancelar</Button>
        <Button loading={salvando} onClick={confirmar}><DollarSign className="w-4 h-4" /> Registrar pagamento</Button>
      </div>
    </div>
  );
}

/** Extensão do arquivo do comprovante (gravado como data URL), para o nome no download */
const EXT_COMPROVANTE: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic" };
export function arquivoDoComprovante(comprovante: string, nome: string) {
  const tipo = /^data:([^;,]+)/.exec(comprovante)?.[1] ?? "";
  const ext = EXT_COMPROVANTE[tipo] ?? tipo.split("/")[1]?.replace(/[^a-z0-9]/gi, "");
  return ext ? `${nome}.${ext}` : nome;
}

function Historico({ contaId }: { contaId: string }) {
  const [pagamentos, setPagamentos] = useState<any[] | null>(null);
  const [erro, setErro] = useState("");

  // auditoria 05/12, F4: falha na busca é erro (com "Tentar de novo"), não "Nenhum pagamento registrado"
  const carregar = useCallback(async () => {
    setErro(""); setPagamentos(null);
    try {
      const r = await fetch(`/api/contas-pagar/${contaId}/pagamentos`);
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d)) { setErro(d?.erro ?? "Não foi possível carregar os pagamentos."); return; }
      setPagamentos(d);
    } catch { setErro("Erro de conexão. Não foi possível carregar os pagamentos."); }
  }, [contaId]);
  useEffect(() => { void carregar(); }, [carregar]);

  if (erro) {
    return (
      <p className="text-sm text-atrasado-texto text-center py-6" role="alert" data-erro-historico-pagamentos>
        {erro} <button type="button" onClick={() => void carregar()} className="font-semibold underline">Tentar de novo</button>
      </p>
    );
  }
  if (pagamentos === null) return <p className="text-sm text-ink-subtle text-center py-6">Carregando…</p>;
  if (pagamentos.length === 0) return <p className="text-sm text-ink-subtle text-center py-6" data-historico-vazio>Nenhum pagamento registrado.</p>;
  return (
    <ul className="divide-y divide-surface-border">
      {pagamentos.map((p, i) => (
        <li key={p.id} className="flex items-center justify-between gap-3 py-2.5" data-pagamento={p.id}>
          <div className="min-w-0">
            <p className={`text-sm font-semibold ${p.estornadoEm ? "text-ink-subtle line-through" : "text-ink"}`}>{formatarMoeda(Number(p.valor))}</p>
            <p className="text-xs text-ink-muted">{formatarData(p.dataPagamento)}{p.formaPagamento ? ` · ${LABELS_FORMA_PAGAMENTO[p.formaPagamento]}` : ""}{p.banco ? ` · ${p.banco}` : ""}</p>
            {Number(p.jurosMulta) > 0 && <p className="text-xs text-ink-muted" data-juros-pagamento>Inclui {formatarMoeda(Number(p.jurosMulta))} de juros ou multa</p>}
            {p.observacao && <p className="text-xs text-ink-subtle truncate">{p.observacao}</p>}
            {/* D10: o estornado fica no histórico, riscado, com quem, quando e o motivo */}
            {p.estornadoEm && <p className="text-xs text-atrasado-texto [overflow-wrap:anywhere]" data-estornado>{textoDoEstorno(p)}</p>}
          </div>
          {/* auditoria 05/12, F5: o comprovante anexado no pagamento (gravado como arquivo embutido) */}
          {p.comprovante && (
            <a href={p.comprovante} target="_blank" rel="noreferrer" download={arquivoDoComprovante(p.comprovante, `comprovante-${pagamentos.length - i}`)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-acento hover:underline shrink-0" data-comprovante-pagamento>
              <Paperclip className="w-3.5 h-3.5" aria-hidden /> Comprovante
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

interface PagamentoLista {
  id: string; valor: number; dataPagamento: string; formaPagamento: string | null; banco: string | null;
  jurosMulta: number | null; estornadoEm: string | null;
}

/**
 * D10: estornar um pagamento registrado errado. Escolhe qual e informa o motivo (obrigatório). O valor volta a faltar,
 * o pagamento fica riscado no histórico, e os juros ou a multa desse pagamento saem do total da conta.
 */
function EstornarPagamento({ conta, onPronto, onCancelar }: { conta: Conta; onPronto: () => void; onCancelar: () => void }) {
  const [lista, setLista] = useState<PagamentoLista[] | null>(null);
  const [escolhido, setEscolhido] = useState("");
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await fetch(`/api/contas-pagar/${conta.id}/pagamentos`);
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok || !Array.isArray(d)) { setErro(d?.erro ?? "Não foi possível carregar os pagamentos."); setLista([]); return; }
        const valendo = (d as PagamentoLista[]).filter((p) => !p.estornadoEm);
        setLista(valendo);
        if (valendo.length === 1) setEscolhido(valendo[0].id); // um só: já vem escolhido
      } catch { if (vivo) { setErro("Erro de conexão. Não foi possível carregar os pagamentos."); setLista([]); } }
    })();
    return () => { vivo = false; };
  }, [conta.id]);

  const sel = lista?.find((p) => p.id === escolhido) ?? null;
  async function estornar() {
    if (!sel) { setErro("Escolha o pagamento a estornar."); return; }
    const inv = motivoTextoInvalido(motivo, "o motivo do estorno");
    if (inv) { setErro(inv); return; }
    setErro(""); setSalvando(true);
    try {
      const res = await fetch(`/api/contas-pagar/${conta.id}/pagamentos/estornar`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pagamentoId: sel.id, motivo: motivo.trim() }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); setErro(e.erro ?? "Não foi possível estornar o pagamento."); return; }
      toast(`Estorno de ${formatarMoeda(sel.valor)} em ${conta.numero}. O valor volta a faltar.`);
      onPronto();
    } catch { setErro("Erro de conexão."); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-4" data-estornar-pagamento-form>
      {erro && <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2" role="alert">{erro}</div>}
      <p className="text-sm text-ink-muted">
        Qual pagamento estornar?{" "}
        <Dica rotulo="Estornar pagamento" texto="Para desfazer um pagamento registrado errado. O valor volta a faltar e o estorno fica no histórico." />
      </p>
      {lista === null ? <p className="text-sm text-ink-muted">Carregando pagamentos…</p> : (
        <ul className="border border-surface-border rounded-lg divide-y divide-surface-border overflow-hidden" data-lista-estorno>
          {lista.map((p) => (
            <li key={p.id}>
              <label className={`flex items-start gap-2 px-3 py-2 cursor-pointer hover:bg-surface-alt ${escolhido === p.id ? "bg-primary-50" : ""}`} data-opcao-estorno={p.id}>
                <input type="radio" name="pagamento-estorno" checked={escolhido === p.id} onChange={() => setEscolhido(p.id)} className="mt-1 accent-primary-600" />
                <span className="flex-1 min-w-0">
                  <span className="flex justify-between gap-2">
                    <span className="text-sm font-medium text-ink">{formatarData(p.dataPagamento)}</span>
                    <span className="text-sm font-semibold tabular-nums text-ink">{formatarMoeda(p.valor)}</span>
                  </span>
                  <span className="block text-xs text-ink-muted">{[p.formaPagamento ? LABELS_FORMA_PAGAMENTO[p.formaPagamento as keyof typeof LABELS_FORMA_PAGAMENTO] : null, p.banco].filter(Boolean).join(" · ")}</span>
                  {Number(p.jurosMulta) > 0 && <span className="block text-xs text-atencao-texto">Inclui {formatarMoeda(Number(p.jurosMulta))} de juros ou multa, que saem do total da conta.</span>}
                </span>
              </label>
            </li>
          ))}
          {lista.length === 0 && <li className="px-3 py-2 text-sm text-ink-muted">Nenhum pagamento para estornar.</li>}
        </ul>
      )}
      <FormField label="Motivo" required>
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={500} placeholder="Ex.: pagamento lançado na conta errada" aria-label="Motivo do estorno" />
      </FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Voltar</Button>
        <Button variant="danger" loading={salvando} onClick={estornar} disabled={!sel} data-confirmar-estorno>
          <Undo2 className="w-4 h-4" /> Estornar {sel ? formatarMoeda(sel.valor) : ""}
        </Button>
      </div>
    </div>
  );
}
