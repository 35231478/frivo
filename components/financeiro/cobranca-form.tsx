"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Copy, FilePlus2 } from "lucide-react";
import { LABELS_FORMA_PAGAMENTO, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { toast } from "@/components/ui/avisos";
import { InputData } from "@/components/ui/input-data";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { TabelaParcelas, mudarParcela } from "@/components/financeiro/editor-parcelas";
import { chaveHojeBR } from "@/lib/fuso";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import {
  DIAS_INTERVALO_PADRAO, MAX_DIAS_INTERVALO, MIN_DIAS_INTERVALO, OPCOES_PARCELAMENTO, dividirEmParcelas, geraParcelas,
  motivoIntervaloInvalido, motivoPlanoInvalido, rotuloParcelamento, vencimentoPadrao,
  type IntervaloParcelas, type Parcelamento, type ParcelaPlano,
} from "@/lib/financeiro/parcelas";

/** Os limites do servidor (app/api/contas-receber) */
export const MAX_CODIGO_REFERENCIA = 60;
export const MAX_NSU = 40;

const AJUDA_COMPETENCIA = "Mês a que a receita pertence. O vencimento é quando o cliente paga.";
const AJUDA_CODIGO = "Número que o cliente usa para identificar a cobrança, como o pedido de compra.";
const AJUDA_INTERVALO = "Mensal: as parcelas vencem no mesmo dia dos meses seguintes (dia 31 em mês curto cai no último dia). A cada N dias: conta a partir do 1º vencimento.";

type Form = {
  clienteId: string;
  competencia: string;
  descricao: string;
  valor: number | null;
  categoriaId: string;
  centroCustoId: string;
  codigoReferencia: string;
  parcelamento: Parcelamento;
  /** Vencimento (ou 1º vencimento) digitado; null = segue o padrão (competência, ou competência + 30 dias) */
  vencimento: string | null;
  intervalo: "MENSAL" | "DIAS";
  dias: string;
  forma: string;
  contaBancariaId: string;
  informarNsu: boolean;
  nsu: string;
  observacao: string;
};

const vazio = (contaPadraoId: string | null): Form => ({
  clienteId: "", competencia: chaveHojeBR(), descricao: "", valor: null, categoriaId: "", centroCustoId: "", codigoReferencia: "",
  parcelamento: "AVISTA", vencimento: null, intervalo: "MENSAL", dias: String(DIAS_INTERVALO_PADRAO), forma: "",
  contaBancariaId: contaPadraoId ?? "", informarNsu: false, nsu: "", observacao: "",
});

type Depois = "voltar" | "clonar" | "nova";

/**
 * NOVA RECEITA — a tela do Conta Azul (docs/contas-receber/proposta.md, Parte 1), com os componentes do Frivo:
 * Informações do lançamento, Condição de pagamento e Observações; rodapé com Voltar e Salvar ▾.
 * `contaPadraoId`: a conta bancária padrão da empresa, que já vem como conta de recebimento.
 */
export function CobrancaForm({ contaPadraoId = null }: { contaPadraoId?: string | null }) {
  const router = useRouter();
  const erros = useErrosDoFormulario();
  const [salvando, setSalvando] = useState(false);
  // A tela recomeça (nova em branco) trocando a chave: os seletores voltam ao estado inicial
  const [versao, setVersao] = useState(0);
  const [f, setF] = useState<Form>(() => vazio(contaPadraoId));
  const upd = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const parcelado = geraParcelas(f.parcelamento);
  const qtd = f.parcelamento === "AVISTA" ? 1 : f.parcelamento;
  const vencimento = f.vencimento ?? vencimentoPadrao(f.competencia, f.parcelamento);
  const intervalo: IntervaloParcelas = f.intervalo === "DIAS" ? { tipo: "DIAS", dias: Number(f.dias) } : { tipo: "MENSAL" };
  const motivoIntervalo = parcelado ? motivoIntervaloInvalido(intervalo) : null;

  // As parcelas saem do valor, da quantidade, do 1º vencimento e do intervalo; cada linha ainda pode ser ajustada.
  // Mudou qualquer um desses, o ajuste à mão recomeça (como no Parcelar).
  const chavePlano = JSON.stringify([f.valor, qtd, vencimento, f.intervalo, f.dias]);
  const [ajuste, setAjuste] = useState<{ chave: string; plano: ParcelaPlano[] } | null>(null);
  const planoBase = parcelado && (f.valor ?? 0) > 0 && vencimento && !motivoIntervalo ? dividirEmParcelas(f.valor!, qtd, vencimento, intervalo) : [];
  const plano = ajuste?.chave === chavePlano ? ajuste.plano : planoBase;
  const motivoPlano = parcelado && plano.length ? motivoPlanoInvalido(f.valor ?? 0, plano) : null;
  const mudarLinha = (i: number, campo: keyof ParcelaPlano, v: string) => setAjuste({ chave: chavePlano, plano: mudarParcela(plano, i, campo, v) });

  function validar() {
    const c: Record<string, string> = {};
    if (!f.clienteId) c.clienteId = "Selecione o cliente.";
    if (!f.competencia) c.dataCompetencia = "Informe a data de competência.";
    if (!f.descricao.trim()) c.descricao = "Informe a descrição.";
    if (!f.valor || f.valor <= 0) c.valor = "Informe um valor maior que zero.";
    if (!f.categoriaId) c.categoriaId = "Escolha a categoria.";
    if (!vencimento) c.dataVencimento = parcelado ? "Informe o 1º vencimento." : "Informe o vencimento.";
    if (motivoIntervalo) c.intervalo = motivoIntervalo;
    if (motivoPlano) c.parcelas = motivoPlano;
    if (f.informarNsu && !f.nsu.trim()) c.nsu = "Informe o NSU ou desmarque a opção.";
    return erros.validar(c);
  }

  async function salvar(depois: Depois) {
    if (salvando || !validar()) return;
    setSalvando(true);
    try {
      const res = await fetch("/api/contas-receber", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clienteId: f.clienteId, dataCompetencia: f.competencia, descricao: f.descricao.trim(), valor: f.valor,
          categoriaId: f.categoriaId, centroCustoId: f.centroCustoId || null, codigoReferencia: f.codigoReferencia.trim() || null,
          dataVencimento: vencimento, formaPagamento: f.forma || null, contaBancariaId: f.contaBancariaId || null,
          nsu: f.informarNsu ? f.nsu.trim() || null : null, observacao: f.observacao.trim() || null,
          ...(parcelado && { parcelas: plano }),
        }),
      });
      if (!res.ok) { erros.erroDaApi(await res.json().catch(() => ({})), "Não foi possível criar a receita."); return; }
      toast(parcelado ? `${plano.length} parcelas criadas.` : "Receita criada.");
      marcarFormularioSalvo();
      if (depois === "voltar") {
        router.push("/financeiro/contas-receber");
        router.refresh();
        return;
      }
      // Clonar: tudo continua preenchido. Nova em branco: competência hoje e a conta de recebimento padrão.
      if (depois === "nova") { setF(vazio(contaPadraoId)); setAjuste(null); setVersao((v) => v + 1); }
      erros.limparTudo();
      window.scrollTo?.({ top: 0, behavior: "smooth" });
    } catch { erros.definirGeral("Erro de conexão."); } finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-5 pb-4" data-form-conta-receber data-nova-receita-form key={versao}>
        <ResumoDeErros />

        <section className={CARD} aria-labelledby="titulo-info-lancamento" data-bloco="informacoes">
          <h2 id="titulo-info-lancamento" className={TITULO}>Informações do lançamento</h2>
          <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-4">
            <FormField label="Cliente" name="clienteId" valor={f.clienteId} required>
              <ClienteCombobox value={f.clienteId} onChange={(v) => upd("clienteId", v)} />
            </FormField>
          </div>
          {/* No celular: competência e valor lado a lado, a descrição na linha de baixo (grid denso) */}
          <div className="grid grid-cols-2 grid-flow-row-dense lg:grid-flow-row lg:grid-cols-[200px_1fr_200px] gap-4">
            <FormField label="Data de competência" name="dataCompetencia" valor={f.competencia} required dica={AJUDA_COMPETENCIA}>
              <InputData value={f.competencia} onChange={(v) => upd("competencia", v)} aria-label="Data de competência" />
            </FormField>
            <FormField label="Descrição" name="descricao" required className="col-span-2 lg:col-span-1">
              <Input value={f.descricao} onChange={(e) => upd("descricao", e.target.value)} maxLength={500} />
            </FormField>
            <FormField label="Valor" name="valor" valor={f.valor} required>
              <InputDinheiro valor={f.valor} onChange={(v) => upd("valor", v)} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-[1fr_1fr_200px] gap-4">
            <FormField label="Categoria" name="categoriaId" valor={f.categoriaId} required className="col-span-2 lg:col-span-1">
              <SeletorCadastro entidade="categorias-financeiras" valor={f.categoriaId} placeholder="Selecione…" editavel onChange={(v) => upd("categoriaId", v)} nome="categoriaId" />
            </FormField>
            <FormField label="Centro de custo">
              <SeletorCadastro entidade="centros-custo" valor={f.centroCustoId} vazio="Opcional" editavel onChange={(v) => upd("centroCustoId", v)} nome="centroCustoId" />
            </FormField>
            <FormField label="Código de referência" name="codigoReferencia" dica={AJUDA_CODIGO}>
              <Input value={f.codigoReferencia} onChange={(e) => upd("codigoReferencia", e.target.value)} maxLength={MAX_CODIGO_REFERENCIA} placeholder="Opcional" />
            </FormField>
          </div>
        </section>

        <section className={CARD} aria-labelledby="titulo-condicao" data-bloco="condicao">
          <h2 id="titulo-condicao" className={TITULO}>Condição de pagamento</h2>
          <div className={cn("grid grid-cols-2 gap-4", parcelado ? "lg:grid-cols-[150px_190px_190px_1fr_1.3fr]" : "lg:grid-cols-[150px_190px_1fr_1.3fr]")}>
            <FormField label="Parcelamento" required>
              <Select value={String(f.parcelamento)} data-parcelamento
                onChange={(e) => upd("parcelamento", e.target.value === "AVISTA" ? "AVISTA" : Number(e.target.value))}>
                {OPCOES_PARCELAMENTO.map((p) => <option key={p} value={p}>{rotuloParcelamento(p)}</option>)}
              </Select>
            </FormField>
            <FormField label={parcelado ? "1º vencimento" : "Vencimento"} name="dataVencimento" valor={vencimento} required>
              <InputData value={vencimento} onChange={(v) => upd("vencimento", v)} aria-label={parcelado ? "Primeiro vencimento" : "Vencimento"} />
            </FormField>
            {parcelado && (
              <FormField label="Intervalo entre parcelas" name="intervalo" dica={AJUDA_INTERVALO} className="col-span-2 lg:col-span-1">
                <div className="space-y-2" data-intervalo>
                  <Select value={f.intervalo} onChange={(e) => upd("intervalo", e.target.value as Form["intervalo"])} aria-label="Intervalo entre parcelas">
                    <option value="MENSAL">Mensal, mesmo dia</option>
                    <option value="DIAS">A cada N dias</option>
                  </Select>
                  {f.intervalo === "DIAS" && (
                    <div className="flex items-center gap-2 text-sm text-ink-muted">
                      A cada
                      <Input type="number" inputMode="numeric" min={MIN_DIAS_INTERVALO} max={MAX_DIAS_INTERVALO} value={f.dias}
                        onChange={(e) => upd("dias", e.target.value)} aria-label="Dias entre as parcelas" className="w-20 text-right tabular-nums" data-intervalo-dias />
                      dias
                    </div>
                  )}
                </div>
              </FormField>
            )}
            <FormField label="Forma de pagamento" className={cn(parcelado && "col-span-2 lg:col-span-1")}>
              <Select value={f.forma} onChange={(e) => upd("forma", e.target.value)}>
                <option value="">Selecione…</option>
                {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </FormField>
            <FormField label="Conta de recebimento" className="col-span-2 lg:col-span-1"
              hint={contaPadraoId && f.contaBancariaId === contaPadraoId ? "Conta padrão da empresa" : undefined}>
              <SeletorCadastro entidade="contas-bancarias" valor={f.contaBancariaId} vazio="Não definida" editavel onChange={(v) => upd("contaBancariaId", v)} nome="contaBancariaId" />
            </FormField>
          </div>
          <div className="space-y-3">
            <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer" data-informar-nsu>
              <input type="checkbox" checked={f.informarNsu} onChange={(e) => upd("informarNsu", e.target.checked)} />
              Informar NSU?
            </label>
            {f.informarNsu && (
              <div className="max-w-xs">
                <FormField label="NSU" name="nsu" required>
                  <Input value={f.nsu} onChange={(e) => upd("nsu", e.target.value)} maxLength={MAX_NSU} autoFocus />
                </FormField>
              </div>
            )}
          </div>
          {parcelado && (
            <details className="group rounded-lg border border-surface-border" data-campo-nome="parcelas" data-parcelas-recolhidas>
              <summary className="flex items-center justify-between cursor-pointer select-none px-4 py-2.5 text-sm font-semibold text-ink">
                Parcelas ({qtd})
                <ChevronDown className="w-4 h-4 text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="px-3 pb-3 space-y-2">
                {plano.length
                  ? <TabelaParcelas plano={plano} total={f.valor ?? 0} onMudar={mudarLinha} descricao={f.descricao.trim()} />
                  : <p className="text-sm text-ink-muted px-1" data-parcelar-sem-valor>Informe o valor e o 1º vencimento para ver as parcelas.</p>}
                {motivoPlano && <p role="alert" className="text-xs text-atrasado-texto font-medium" data-motivo-plano>{motivoPlano}</p>}
              </div>
            </details>
          )}
        </section>

        <section className={CARD} aria-labelledby="titulo-observacoes" data-bloco="observacoes">
          <h2 id="titulo-observacoes" className={TITULO}>Observações</h2>
          <FormField label="Observações" rotuloOculto>
            <Textarea value={f.observacao} onChange={(e) => upd("observacao", e.target.value)} rows={3} maxLength={2000} placeholder="Opcional" />
          </FormField>
        </section>

        {/* Rodapé fixo: Voltar e Salvar ▾ (salvar e clonar, salvar e nova em branco) */}
        <div className="sticky bottom-20 lg:bottom-4 z-20" data-rodape-nova-receita>
          <div className="flex items-center justify-between gap-3 bg-white/95 backdrop-blur border border-surface-border rounded-card shadow-lg px-4 py-3">
            <Button type="button" variant="secondary" onClick={() => router.back()} data-voltar>Voltar</Button>
            <div className="inline-flex" data-salvar-dividido>
              <Button type="button" loading={salvando} onClick={() => salvar("voltar")} className="rounded-r-none" data-salvar>Salvar</Button>
              <MenuAcoes rotulo="Mais opções de salvar" largura="w-56" ocupado={false}
                gatilho={<ChevronDown className="w-4 h-4" />} dadosGatilho={{ "data-salvar-mais": "" }}
                classeGatilho="inline-flex items-center px-2.5 rounded-r-lg rounded-l-none border-l border-white/30 bg-acento text-white hover:bg-acento-hover disabled:opacity-60">
                {(fechar) => (
                  <>
                    <ItemMenu id="salvar-clonar" icone={Copy} onClick={() => { fechar(); void salvar("clonar"); }}>Salvar e clonar</ItemMenu>
                    <ItemMenu id="salvar-nova" icone={FilePlus2} onClick={() => { fechar(); void salvar("nova"); }}>Salvar e nova em branco</ItemMenu>
                  </>
                )}
              </MenuAcoes>
            </div>
          </div>
        </div>
      </div>
    </ErrosDoFormulario>
  );
}

const CARD = "bg-white rounded-card shadow-card border border-surface-border p-5 sm:p-6 space-y-5";
const TITULO = "text-base font-semibold text-ink";
