"use client";

import { AvisoIssAlto } from "@/components/fiscal/aviso-iss-alto";
import { useRouter } from "next/navigation";
import { aVista } from "@/components/ui/a-vista";
import { useGravarConfig } from "@/lib/ao-mesmo-tempo/gravar";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_ORCAMENTO } from "@/lib/config/padroes";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { SomenteLeitura } from "@/components/config/permissao-config";
import { Input } from "@/components/ui/input";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { EscolhaCobrancaMateriais } from "@/components/orcamento/escolha-cobranca-materiais";
import { regraDeCobranca, type CobrancaMateriais } from "@/lib/orcamentos/materiais";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { ToggleGroup } from "@/components/ui/toggle-switch";
import { DIAS_ALERTA_PEDIDO_PADRAO } from "@/lib/pedido-cliente/regra";
import { DIAS_PENDENCIA_MAX, DIAS_PENDENCIA_PADRAO } from "@/lib/orcamentos/pendencia";
import { validarFormato } from "@/lib/forms/erros";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { MSG_REGUA, lerRegua, reguaEfetiva, textoRegua } from "@/lib/pedido-cliente/lembretes";
import {
  GARANTIAS_PECAS_SUGERIDAS, GARANTIAS_SERVICO_SUGERIDAS, NaoInclusoCampo, NormasCampo,
} from "@/components/orcamento/campos-corporativos";

export interface PadroesOrcamentoTela {
  orcamentoValidadeDias: number;
  orcamentoGarantiaServico: string | null;
  orcamentoGarantiaPecas: string | null;
  orcamentoNaoIncluso: string | null;
  orcamentoNormas: string[];
  /** Leva D: padrão de "mostrar materiais" no documento do cliente */
  orcamentoMostrarMateriais?: boolean;
  /** "Orçamento E2": como a empresa cobra os materiais */
  orcamentoCobrancaMateriais?: string | null;
  /** Pedido do cliente: o sino avisa depois de tantos dias esperando */
  pedidoClienteDiasAlerta?: number;
  /** PC-2: lembretes por e-mail ao contato de compras e a régua (dias) */
  pedidoLembretesAtivo?: boolean;
  pedidoLembretesDias?: number[];
  /** R5: o prazo do "Orçamento a fazer" (dias úteis) */
  orcamentoPendenciaDias?: number;
  /** CF-07: vieram das Preferências — a alíquota de ISS do orçamento novo e o que nasce quando o orçamento é aprovado */
  issAliquota?: number;
  aprovacaoGeraOs?: boolean;
  aprovacaoGeraCobranca?: boolean;
  /** O quadro Pagamento na página do orçamento aprovado (link e portal) */
  orcamentoPagamentoNoLink?: boolean;
}

/* Orçamentos 18d (lib/orcamentos/aprovado-server): aprovado pelo escritório ou pelo cliente no link */
const DICA_APROVACAO_OS = "Ligado: a OS é criada sem técnico e sem data, na fila Sem técnico. Desligado: use Gerar OS.";
const DICA_APROVACAO_COBRANCA = "Ligado: a conta a receber é criada com o total. Desligado: fature pela OS ou em partes.";
const DICA_PAGAMENTO_NO_LINK = "No link e no portal: o boleto já emitido ou, sem boleto, o Pix do cadastro da empresa. Nada é emitido.";
const DICA_ISS = "Somada ao total dos serviços, após o desconto. No orçamento, aparece em linha própria; no documento do cliente, embutida nos preços. Use 0 para não aplicar.";
const DICA_ISS_ALEM = " Na NFS-e e na retenção, entra quando o serviço e a cidade não têm alíquota própria.";

/** Os três prazos em dias: vazio, fração ou fora da faixa é erro no campo (o servidor confere a mesma faixa) */
const PRAZOS = {
  orcamentoValidadeDias: { max: 365, erro: "Informe de 1 a 365 dias." },
  pedidoClienteDiasAlerta: { max: 90, erro: "Informe de 1 a 90 dias." },
  orcamentoPendenciaDias: { max: DIAS_PENDENCIA_MAX, erro: `Informe de 1 a ${DIAS_PENDENCIA_MAX} dias úteis.` },
} as const;
const erroDoPrazo = (campo: keyof typeof PRAZOS, texto: string) => {
  const n = Number(texto);
  return texto.trim() && Number.isInteger(n) && n >= 1 && n <= PRAZOS[campo].max ? null : PRAZOS[campo].erro;
};

/**
 * Configurações › Orçamentos e propostas: o que o orçamento NOVO já traz preenchido (validade,
 * garantias, não incluso, normas e as opções do documento do cliente). Cada orçamento grava os seus e pode editar; mudar aqui não mexe
 * nos que já existem. Salvou: toast. Sem Configurações › gerenciar: só leitura, sem o botão Salvar.
 */
export function OrcamentoPadroesClient({ inicial, podeEditar }: { inicial: PadroesOrcamentoTela; podeEditar: boolean }) {
  const router = useRouter();
  const [validade, setValidade] = useState(String(inicial.orcamentoValidadeDias ?? PADRAO_ORCAMENTO.orcamentoValidadeDias));
  const [garantiaServico, setGarantiaServico] = useState(inicial.orcamentoGarantiaServico ?? "");
  const [garantiaPecas, setGarantiaPecas] = useState(inicial.orcamentoGarantiaPecas ?? "");
  const [naoIncluso, setNaoIncluso] = useState(inicial.orcamentoNaoIncluso ?? "");
  const [normas, setNormas] = useState<string[]>(inicial.orcamentoNormas ?? []);
  const [mostrarMateriais, setMostrarMateriais] = useState(inicial.orcamentoMostrarMateriais !== false);
  const [cobranca, setCobranca] = useState<CobrancaMateriais>(regraDeCobranca(inicial.orcamentoCobrancaMateriais));
  const [diasPedido, setDiasPedido] = useState(String(inicial.pedidoClienteDiasAlerta ?? DIAS_ALERTA_PEDIDO_PADRAO));
  const [lembretes, setLembretes] = useState(inicial.pedidoLembretesAtivo !== false);
  const [regua, setRegua] = useState(reguaEfetiva(inicial.pedidoLembretesDias).join(", "));
  const reguaLida = lerRegua(regua);
  const [diasAFazer, setDiasAFazer] = useState(String(inicial.orcamentoPendenciaDias ?? DIAS_PENDENCIA_PADRAO));
  // Texto livre (aceita vírgula); vai como número no salvar
  const [issTexto, setIssTexto] = useState(String(inicial.issAliquota ?? 0).replace(".", ","));
  const [geraOs, setGeraOs] = useState(inicial.aprovacaoGeraOs !== false);
  const [geraCobranca, setGeraCobranca] = useState(inicial.aprovacaoGeraCobranca !== false);
  const [pagamentoNoLink, setPagamentoNoLink] = useState(inicial.orcamentoPagamentoNoLink !== false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // ERRO NO CAMPO: o ISS (formato e o recusado pelo servidor) é marcado no próprio campo
  const erros = useErrosDoFormulario();
  const mudou = <T,>(f: (v: T) => void) => (v: T) => { f(v); setMsg(null); };

  const corpo = {
    orcamentoValidadeDias: validade,
    orcamentoGarantiaServico: garantiaServico,
    orcamentoGarantiaPecas: garantiaPecas,
    orcamentoNaoIncluso: naoIncluso,
    orcamentoNormas: normas,
    orcamentoMostrarMateriais: mostrarMateriais,
    orcamentoCobrancaMateriais: cobranca,
    pedidoClienteDiasAlerta: diasPedido,
    pedidoLembretesAtivo: lembretes,
    ...(reguaLida ? { pedidoLembretesDias: reguaLida } : {}),
    orcamentoPendenciaDias: diasAFazer,
    issAliquota: issTexto.trim() === "" ? 0 : issTexto,
    aprovacaoGeraOs: geraOs,
    aprovacaoGeraCobranca: geraCobranca,
    orcamentoPagamentoNoLink: pagamentoNoLink,
  };
  const gravar = useGravarConfig("/api/configuracoes", corpo);

  async function salvar() {
    if (lembretes && !reguaLida) { setMsg(MSG_REGUA); return; }
    const erroIss = validarFormato("valor", issTexto);
    const prazos = { orcamentoValidadeDias: validade, pedidoClienteDiasAlerta: diasPedido, orcamentoPendenciaDias: diasAFazer };
    const campos: Record<string, string> = erroIss ? { issAliquota: erroIss } : {};
    for (const c of Object.keys(prazos) as (keyof typeof prazos)[]) { const e = erroDoPrazo(c, prazos[c]); if (e) campos[c] = e; }
    if (!erros.validar(campos)) return;
    setSalvando(true); setMsg(null);
    try {
      const r = await gravar(corpo);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (j?.campos && typeof j.campos === "object") { erros.erroDaApi(j, "Não foi possível salvar. Tente de novo."); return; }
        setMsg(j.erro ?? "Não foi possível salvar. Tente de novo."); return;
      }
      toast("Padrões salvos. Valem para os próximos orçamentos.");
      router.refresh();
    } catch {
      setMsg("Sem conexão. Tente de novo.");
    } finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
    <div ref={erros.ref} className="bg-white rounded-card border border-surface-border p-6 space-y-8" data-padroes-orcamento>
      <ResumoDeErros />
      <fieldset disabled={!podeEditar} className="space-y-8 disabled:opacity-90">
        <FormSection title="Validade e garantias">
          <FormGrid cols={3}>
            <FormField label="Validade padrão (dias)" name="orcamentoValidadeDias" dica="A validade do novo orçamento é a data de criação somada a este número de dias. Pode ser alterada em cada orçamento.">
              <Input type="number" inputMode="numeric" min={1} max={365} value={validade} onChange={(e) => mudou(setValidade)(e.target.value)} data-validade-dias />
            </FormField>
            <FormField label="Garantia dos serviços" dica="Impressa nas Condições do orçamento.">
              <Input value={garantiaServico} onChange={(e) => mudou(setGarantiaServico)(e.target.value)} list="padrao-garantia-servico" maxLength={200} placeholder="Ex.: 90 dias" data-garantia-servico />
            </FormField>
            <FormField label="Garantia das peças" dica="Impressa nas Condições do orçamento.">
              <Input value={garantiaPecas} onChange={(e) => mudou(setGarantiaPecas)(e.target.value)} list="padrao-garantia-pecas" maxLength={200} placeholder="Ex.: Conforme garantia do fabricante" data-garantia-pecas />
            </FormField>
          </FormGrid>
          <datalist id="padrao-garantia-servico">{GARANTIAS_SERVICO_SUGERIDAS.map((v) => <option key={v} value={v} />)}</datalist>
          <datalist id="padrao-garantia-pecas">{GARANTIAS_PECAS_SUGERIDAS.map((v) => <option key={v} value={v} />)}</datalist>
        </FormSection>

        <FormSection title="ISS">
          <FormGrid cols={3}>
            <FormField label="Alíquota de ISS sobre serviços (%)" name="issAliquota" formato="valor" dica={DICA_ISS + DICA_ISS_ALEM}>
              <Input id="cfg-iss" inputMode="decimal" value={issTexto} placeholder="0" data-iss-orcamento
                onChange={(e) => mudou(setIssTexto)(e.target.value.replace(/[^\d.,]/g, ""))} />
            </FormField>
          </FormGrid>
          <div className="mt-1.5 space-y-1">
            <AvisoIssAlto valor={issTexto} />
            <p className="text-xs text-ink-muted" data-iss-alcance>Vale no orçamento novo, na NFS-e ainda não emitida e na retenção, sem alíquota própria no serviço.</p>
          </div>
        </FormSection>

        {/* Orçamentos 18d (lib/orcamentos/aprovado-server): aprovado pelo escritório ou pelo cliente no link */}
        <ToggleGroup title="Quando o orçamento é aprovado">
          <div data-cfg-aprovacao-gera-os>
            <ToggleSwitch label="Gerar a OS sozinho" dica={DICA_APROVACAO_OS} checked={geraOs} disabled={!podeEditar} onChange={mudou(setGeraOs)} />
          </div>
          <div data-cfg-aprovacao-gera-cobranca>
            <ToggleSwitch label="Gerar a cobrança sozinho" dica={DICA_APROVACAO_COBRANCA} checked={geraCobranca} disabled={!podeEditar} onChange={mudou(setGeraCobranca)} />
          </div>
          <div data-cfg-pagamento-no-link>
            <ToggleSwitch label="Mostrar o pagamento ao cliente" dica={DICA_PAGAMENTO_NO_LINK} checked={pagamentoNoLink} disabled={!podeEditar} onChange={mudou(setPagamentoNoLink)} />
          </div>
        </ToggleGroup>

        <FormSection title="Não incluso" dica="Itens listados como “Não incluso” em cada novo orçamento. Em branco, o bloco aparece apenas quando preenchido no orçamento.">
          <NaoInclusoCampo id="padrao-nao-incluso" valor={naoIncluso} onChange={mudou(setNaoIncluso)} />
        </FormSection>

        <FormSection title="Materiais" dica="Vale para os orçamentos e as OS novos; os que já existem ficam como nasceram. A peça vai sempre à parte. Em cada orçamento, um item pode passar de Material para Peça e vice-versa.">
          <div className="space-y-4" data-padroes-materiais>
            <FormField label="Como os materiais entram na cobrança">
              <EscolhaCobrancaMateriais valor={cobranca} onChange={mudou(setCobranca)} disabled={!podeEditar} />
            </FormField>
            {/* Cobrado à parte: os materiais já aparecem ao cliente em linha própria, com valor — a lista não se aplica */}
            {cobranca === "INCLUSO" && (
              <div data-padrao-mostrar-materiais>
                <ToggleSwitch
                  label="Mostrar a lista de materiais ao cliente"
                  description="Dentro de cada serviço, sem valor."
                  checked={mostrarMateriais} disabled={!podeEditar}
                  onChange={mudou(setMostrarMateriais)}
                />
              </div>
            )}
          </div>
        </FormSection>

        <FormSection title="Pedido do cliente" dica="Para os clientes que só pagam com o pedido deles (marcado na ficha do cliente). A OS que espera o pedido aparece no painel de pendências desde o primeiro dia; o sino avisa depois deste prazo, contado da conclusão da OS (no modo “para executar e faturar”, da aprovação).">
          <FormGrid cols={3}>
            <FormField label="Avisar no sino depois de (dias)" name="pedidoClienteDiasAlerta">
              <Input type="number" inputMode="numeric" min={1} max={90} value={diasPedido} onChange={(e) => mudou(setDiasPedido)(e.target.value)} data-dias-pedido-cliente />
            </FormField>
          </FormGrid>
          <div className="mt-4 space-y-3" data-lembretes-pedido>
            <ToggleSwitch
              label="Lembrar o contato de compras por e-mail"
              description="Com a lista do que espera o pedido e o link do portal."
              dica="O e-mail vai ao contato de compras da ficha do cliente, que anexa o pedido de compra pelo portal. Cada cliente pode desligar na ficha (Cobrança e faturamento)."
              checked={lembretes} disabled={!podeEditar}
              onChange={mudou(setLembretes)}
            />
            {lembretes && (
              <FormGrid cols={3}>
                <FormField label="Enviar nos dias" hint={reguaLida ? `Após ${textoRegua(reguaLida)} de espera` : undefined} error={!reguaLida ? MSG_REGUA : undefined}
                  dica="Dias contados da conclusão da OS (no modo “para executar e faturar”, da aprovação). Cada etapa vai uma vez; o que já tem pedido, foi liberado ou está em conferência não entra.">
                  <Input value={regua} onChange={(e) => mudou(setRegua)(e.target.value)} placeholder="3, 7, 15" error={!reguaLida} data-regua-lembretes />
                </FormField>
              </FormGrid>
            )}
          </div>
        </FormSection>

        <FormSection title="Orçamento a fazer" dica="OS concluída que pede orçamento (pelo tipo de OS ou pelo técnico no app) gera o aviso para quem faz orçamento. Ele aparece no sino, nas Pendências e por e-mail. Ao vencer o prazo, um novo aviso sai por e-mail.">
          <FormGrid cols={3}>
            <FormField label="Prazo (dias úteis)" name="orcamentoPendenciaDias" dica="Contados no horário comercial da empresa (Configurações › Horário comercial). Feriados não contam.">
              <Input type="number" inputMode="numeric" min={1} max={DIAS_PENDENCIA_MAX} value={diasAFazer} onChange={(e) => mudou(setDiasAFazer)(e.target.value)} data-dias-orcamento-a-fazer />
            </FormField>
          </FormGrid>
        </FormSection>

        <FormSection title="Normas atendidas" dica="As normas marcadas vêm selecionadas em cada novo orçamento. Para orçamentos simples, deixe-as desmarcadas e selecione no orçamento quando necessário.">
          <NormasCampo valor={normas} onChange={mudou(setNormas)} />
        </FormSection>
      </fieldset>

      {msg && <div ref={aVista} role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3" data-erro-padroes-orcamento>{msg}</div>}
      {podeEditar ? (
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-linha">
          <VoltarAoPadrao fica="ISS, Não incluso e Normas ficam como estão." aplicar={() => {
            const d = PADRAO_ORCAMENTO;
            setValidade(String(d.orcamentoValidadeDias)); setGarantiaServico(d.orcamentoGarantiaServico); setGarantiaPecas(d.orcamentoGarantiaPecas);
            setMostrarMateriais(d.orcamentoMostrarMateriais); setCobranca(d.orcamentoCobrancaMateriais); setDiasPedido(String(d.pedidoClienteDiasAlerta)); setLembretes(d.pedidoLembretesAtivo);
            setRegua(reguaEfetiva(null).join(", ")); setDiasAFazer(String(d.orcamentoPendenciaDias)); setGeraOs(d.aprovacaoGeraOs); setGeraCobranca(d.aprovacaoGeraCobranca); setPagamentoNoLink(d.orcamentoPagamentoNoLink); setMsg(null);
          }} />
          <Button onClick={salvar} loading={salvando} data-salvar-padroes-orcamento>Salvar</Button>
        </div>
      ) : (
        <SomenteLeitura />
      )}
    </div>
    </ErrosDoFormulario>
  );
}
