"use client";

import { useRouter } from "next/navigation";
import { aVista } from "@/components/ui/a-vista";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { DICA_COMISSAO_GARANTIA } from "@/lib/garantia/regras";
import { VoltarAoPadrao } from "@/components/config/voltar-ao-padrao";
import { PADRAO_COMISSOES } from "@/lib/config/padroes";
import { ExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { numeroDigitado } from "@/lib/forms/erros";
import { useState } from "react";
import { ChevronDown, Pencil, Plus, Power, PowerOff, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Drawer } from "@/components/ui/drawer";
import { Select } from "@/components/ui/select";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import {
  AVISO_RETORNO_PASSADO, MSG_PRAZO_RETORNO, BASES, BASES_CONTRATO, DIVISOES, MESES_MAX, MESES_PADRAO, ROTULO_TIPO_CONTRATO, TIPOS_CONTRATO, textoDosMeses, MAX_DIA_FIXO, MAX_DIA_UTIL, ORDEM_PRECEDENCIA, PAPEIS_ATIVOS, QUANDO, QUANDO_EXECUTOR, QUEM, RETORNO_DIAS_MAX, ROTULO_BASE, ROTULO_DIVISAO,
  ROTULO_QUANDO, ROTULO_QUANDO_EXECUTOR, ROTULO_VENCIMENTO_TIPO, SOBRE, VENCIMENTO_TIPOS, descricaoDoVencimento,
  type Base, type Divisao, type Papel, type Quando, type QuandoExecutor, type Quem, type RegraComissao, type Sobre, type VencimentoFechamento, type VencimentoTipo,
} from "@/lib/comissoes/regras";
import { fraseDaRegra, resumoDoPagamento } from "@/lib/comissoes/frase";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export interface RegraNaTela extends RegraComissao { ativo: boolean; nomes: { pessoa: string | null; cargo: string | null; servico: string | null } }
export interface TetoNaTela { id: string; quemTipo: "PESSOA" | "CARGO"; usuarioId: string | null; cargoId: string | null; valor: number; ativo: boolean; nome: string }
export interface ConfigComissoes {
  quando: Quando; liquidaImpostos: boolean;
  /** COM-1.1: o vencimento da conta a pagar do fechamento */
  vencimento: VencimentoFechamento;
  /** COM-2: o técnico — quando fica devida, os dias do retorno e os tipos de OS que contam como retorno */
  executorQuando: QuandoExecutor; retornoDias: number; tiposRetorno: string[];
  /** COM-1.2: a renovação do contrato abre um ciclo novo de comissão */
  renovacaoGera: boolean;
}
export interface TelaComissoesDados {
  regras: RegraNaTela[];
  config: ConfigComissoes;
  opcoes: { pessoas: { id: string; nome: string }[]; cargos: { id: string; nome: string }[]; servicos: { id: string; nome: string }[]; categorias: string[]; tiposOs: { id: string; nome: string; ativo?: boolean }[] };
  tetos: TetoNaTela[];
}

const DICA_PRECEDENCIA = `Quando mais de uma regra serve, vale a primeira nesta ordem: ${ORDEM_PRECEDENCIA.map((o, i) => `${i + 1}. ${o}`).join("; ")}. O item manda, a pessoa desempata; peças só valem para as linhas de peça. Exemplo: Ana tem 7% fixo (pessoa + todos os serviços); no item Instalação VRF vale a regra do serviço (3%). Regra não se apaga: inativada, a comissão que já nasceu guarda a regra como era.`;
const DICA_QUANDO = "Por data de recebimento: cada parcela paga libera a parte proporcional da comissão. Na aprovação do orçamento ou na conclusão da OS: libera tudo de uma vez (e estorna se a fatura for cancelada). O fechamento do mês mostra por data de emissão da fatura ou de recebimento. A comissão nasce na aprovação e guarda a regra daquele dia: mudar aqui não mexe no passado.";
const DICA_VENCIMENTO = "A data de vencimento da conta a pagar que o fechamento do mês gera para cada pessoa (bônus e comissão juntos). Dia útil = segunda a sexta; feriados não entram. Se a data já passou quando o mês é fechado, vence no dia.";

const DICA_EXECUTOR = "A comissão do técnico nasce por equipamento atendido com o relatório completo (checklist, fotos, medições e formulário que a OS pede) e fica Prevista. Ela é liberada no gatilho escolhido. Na % da venda, cada equipamento ganha a parte da linha (valor ÷ equipamentos da OS).";
const DICA_EXECUTOR_GARANTIA = `${DICA_EXECUTOR} ${DICA_COMISSAO_GARANTIA}`;
const DICA_RETORNO = "Outra OS de um tipo de retorno, no mesmo equipamento, dentro destes dias depois do serviço: a comissão do técnico fica em revisão (não libera) até o encarregado decidir, em Desempenho › Fechamento. Quem registrou o problema no serviço não entra. É o mesmo prazo do Desempenho: mudar aqui muda lá.";
const DICA_DIVISAO = "Igual: cada técnico da atividade recebe a mesma parte. Para quem executou: vai para quem marcou o equipamento como feito. % por cargo: pelo cargo de quem estava lá (60/40 entre Técnico e Ajudante, por exemplo). Pelas horas de cada um: proporcional às horas de cada técnico presente na atividade (sem horas registradas, parte igual). Quem fez sozinho recebe tudo. Entra na divisão quem participou da atividade, com ou sem login; quem não tem regra, ou tem regra zero, não recebe e a parte vai para os outros.";
const DICA_TETO = "O máximo de comissão por mês. O teto da pessoa vence o do cargo. O que passar fica para o mês seguinte (não se perde).";
const DICA_CONTRATO = "Regras com \"Sobre: Contratos\". A comissão é do vendedor do contrato e nasce prevista quando o contrato vira Ativo. Cada mensalidade recebida dentro da janela libera a parte dela; o valor fixo sai com a 1ª mensalidade recebida. Contrato cancelado ou suspenso para de gerar dali em diante; mensalidade estornada estorna a comissão dela. Contratos de antes não geram nada.";
const DICA_MESES = "Conta a partir do 1º mês do contrato. 0 = enquanto o contrato estiver ativo.";

type Form = {
  id?: string; quemTipo: Quem; usuarioId: string; cargoId: string; papel: Papel; sobreTipo: Sobre; categoria: string; servicoId: string; base: Base; valor: string;
  divisao: Divisao; divisaoCargos: Record<string, string>;
  /** COM-1.2: "Sobre: Contratos" — o tipo ("" = todos os contratos) e a janela de meses do "% das mensalidades" */
  tipoContrato: string; meses: string;
};
const VAZIO: Form = {
  quemTipo: "TODOS", usuarioId: "", cargoId: "", papel: "VENDEDOR", sobreTipo: "TODOS_SERVICOS", categoria: "", servicoId: "", base: "PERC_VENDA", valor: "", divisao: "IGUAL", divisaoCargos: {},
  tipoContrato: "", meses: String(MESES_PADRAO),
};
const ehBaseDeContrato = (b: Base) => (BASES_CONTRATO as readonly string[]).includes(b);
/** `id`: editando um teto que já existe (C8); sem ele, é um teto novo */
type FormTeto = { id?: string; ativo?: boolean; quemTipo: "PESSOA" | "CARGO"; usuarioId: string; cargoId: string; valor: string };
/** "1.500" é mil e quinhentos (a leitura única de lib/forms/erros); vazio ou inválido = NaN e o servidor recusa */
const numero = (v: string) => numeroDigitado(String(v)) ?? NaN;

/**
 * COM-1 — Configurações › Comissões. A tela é a LISTA DAS REGRAS em linguagem natural (lib/comissoes/frase) e um
 * resumo do pagamento; criar/editar abre numa gaveta com o caminho curto (quem recebe, sobre o quê, quanto) e o resto
 * recolhido em "Mais opções". Quando paga, vencimento, técnico, contrato e tetos ficam na gaveta "Pagamento".
 * Regra não se apaga: inativa. O servidor confere tudo; nada aqui mexe no motor das comissões.
 */
export function ComissoesClient({ inicial }: { inicial: TelaComissoesDados }) {
  const router = useRouter();
  const [dados, setDados] = useState(inicial);
  const [config, setConfig] = useState(inicial.config);
  const [salvandoConfig, setSalvandoConfig] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [teto, setTeto] = useState<FormTeto | null>(null);
  const [erroTeto, setErroTeto] = useState<string | null>(null);
  const [salvandoTeto, setSalvandoTeto] = useState(false);
  const [diaTexto, setDiaTexto] = useState(String(inicial.config.vencimento.dia));
  const [configAberta, setConfigAberta] = useState(false);
  const [maisOpcoes, setMaisOpcoes] = useState(false);
  const maxDia = config.vencimento.tipo === "DIA_UTIL" ? MAX_DIA_UTIL : MAX_DIA_FIXO;
  const diaNum = Number(diaTexto);
  const diaOk = Number.isInteger(diaNum) && diaNum >= 1 && diaNum <= maxDia;
  // Um 0 antigo não trava o resto: só o prazo mexido precisa estar na faixa que o servidor aceita
  const mudouRetorno = config.retornoDias !== dados.config.retornoDias;
  const retornoOk = !mudouRetorno || (config.retornoDias >= 1 && config.retornoDias <= RETORNO_DIAS_MAX);
  const mudouTipos = [...config.tiposRetorno].sort().join() !== [...dados.config.tiposRetorno].sort().join();
  const mudou = config.quando !== dados.config.quando || config.liquidaImpostos !== dados.config.liquidaImpostos
    || config.vencimento.tipo !== dados.config.vencimento.tipo || (diaOk && diaNum !== dados.config.vencimento.dia)
    // COM-2: o técnico
    || config.executorQuando !== dados.config.executorQuando || mudouRetorno || mudouTipos
    // COM-1.2: o contrato
    || config.renovacaoGera !== dados.config.renovacaoGera;
  const temExecutor = dados.regras.some((r) => r.papel === "EXECUTOR" && r.ativo);

  async function recarregar() {
    const r = await fetch("/api/comissoes").catch(() => null);
    if (r?.ok) setDados(await r.json());
    router.refresh();
  }

  const paraGravar = (c: typeof config) => ({
    quando: c.quando, liquidaImpostos: c.liquidaImpostos, vencimentoTipo: c.vencimento.tipo, vencimentoDia: c.vencimento.dia,
    executorQuando: c.executorQuando, tiposRetorno: [...c.tiposRetorno].sort(), renovacaoGera: c.renovacaoGera,
  });
  async function salvarConfig() {
    setSalvandoConfig(true);
    try {
      const vencimento = { tipo: config.vencimento.tipo, dia: diaNum };
      // CF-10: o prazo é o mesmo do Desempenho; só vai quando mudou (um 0 antigo não trava o resto)
      const r = await gravarConferindoMudanca("/api/comissoes", {
        ...paraGravar({ ...config, vencimento }), ...(mudouRetorno && { retornoDias: config.retornoDias }),
        antes: { ...paraGravar(dados.config), ...(mudouRetorno && { retornoDias: dados.config.retornoDias }) },
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      setConfig((c) => ({ ...c, vencimento }));
      setDados((x) => ({ ...x, config: { ...config, vencimento } }));
      toast("Pagamento das comissões salvo.");
      router.refresh();
    } catch { toast("Sem conexão: nada foi salvo. Tente de novo.", "erro"); } finally { setSalvandoConfig(false); }
  }

  const corpoDaRegra = (f: Form, extra: { ativo?: boolean } = {}) => ({
    quemTipo: f.quemTipo, usuarioId: f.usuarioId || null, cargoId: f.cargoId || null, papel: f.papel, sobreTipo: f.sobreTipo,
    categoria: f.categoria || null, servicoId: f.servicoId || null, base: f.base, valor: numero(f.valor), ...extra,
    // COM-2: a divisão só vai no Executor
    ...(f.papel === "EXECUTOR" ? {
      divisao: f.divisao,
      divisaoCargos: f.divisao === "POR_CARGO" ? Object.fromEntries(Object.entries(f.divisaoCargos).filter(([, v]) => v.trim()).map(([k, v]) => [k, numero(v)])) : null,
    } : {}),
    // COM-1.2: o tipo de contrato só em "Sobre: Contratos"; a janela só no "% das mensalidades"
    ...(f.sobreTipo === "CONTRATOS" ? { tipoContrato: f.tipoContrato || null } : {}),
    ...(f.base === "PERC_MENSALIDADE" ? { meses: f.meses.trim() === "" ? MESES_PADRAO : Number(f.meses) } : {}),
  });
  /**
   * A regra do técnico também pega serviço já feito (decisão do Edione: aqui só avisa antes, com o número de OS).
   * Pergunta ao criar, ao reativar e quando muda quem recebe, sobre o quê ou a divisão. true = pode salvar.
   */
  async function confirmarPassado(f: Form, extra: { ativo?: boolean } = {}): Promise<boolean> {
    if (f.papel !== "EXECUTOR") return true;
    const antes = f.id ? dados.regras.find((r) => r.id === f.id) : undefined;
    if (antes && !antes.ativo && !extra.ativo) return true;
    const alvo = (x: Form) => JSON.stringify([x.papel, x.quemTipo, x.usuarioId, x.cargoId, x.sobreTipo, x.categoria.trim(), x.servicoId, x.divisao, x.divisaoCargos]);
    if (antes?.ativo && alvo(paraForm(antes)) === alvo(f)) return true;
    const r = await fetch("/api/comissoes/regras/alcance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpoDaRegra(f, extra)) }).catch(() => null);
    const d = await r?.json().catch(() => null) ?? {};
    // Campo inválido: o próprio salvar mostra o erro; sem a contagem, avisa sem o número
    if (r?.status === 400 || (r?.ok && !d.os)) return true;
    const dias = `nos últimos ${d.dias ?? 180} dias`;
    const pega = !r?.ok ? `OS já atendidas ${dias} entram nesta regra.` : d.os === 1 ? `Até 1 OS já atendida ${dias} entra nesta regra.` : `Até ${d.os} OS já atendidas ${dias} entram nesta regra.`;
    return confirmar({
      titulo: "A regra pega serviços já feitos",
      mensagem: [pega, "A comissão liberada vai para o próximo fechamento.", antes && "A ainda prevista passa para quem a regra indicar."].filter(Boolean).join(" "),
      confirmarTexto: antes && !extra.ativo ? "Salvar regra" : antes ? "Reativar" : "Criar regra", cancelarTexto: "Voltar",
    });
  }

  async function gravar(f: Form, extra: { ativo?: boolean } = {}) {
    const corpo = corpoDaRegra(f, extra);
    const r = await fetch(f.id ? `/api/comissoes/regras/${f.id}` : "/api/comissoes/regras", {
      method: f.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
    });
    const d = await r.json().catch(() => ({}));
    return r.ok ? null : (d.erro ?? "Não foi possível salvar a regra. Tente de novo.");
  }

  async function salvarRegra() {
    if (!form) return;
    setSalvando(true); setErro(null);
    try {
      if (!(await confirmarPassado(form))) return;
      const e = await gravar(form);
      if (e) { setErro(e); return; }
      toast(form.id ? "Regra atualizada." : "Regra criada.");
      setForm(null);
      await recarregar();
    } catch { setErro("Sem conexão: a regra não foi salva. Tente de novo."); } finally { setSalvando(false); }
  }

  async function alternar(r: RegraNaTela) {
    // Como o Inativar dos cadastros: confirma antes (vale já na próxima venda)
    if (r.ativo && !(await confirmar({ titulo: "Inativar a regra?", mensagem: "Deixa de gerar comissão nova. As comissões já geradas ficam.", confirmarTexto: "Inativar", cancelarTexto: "Voltar", perigo: true }))) return;
    if (!r.ativo && !(await confirmarPassado(paraForm(r), { ativo: true }))) return;
    const e = await gravar({ ...paraForm(r) }, { ativo: !r.ativo }).catch(() => "Sem conexão: a regra continua como estava. Tente de novo.");
    if (e) { toast(e, "erro"); return; }
    toast(r.ativo ? "Regra inativada." : "Regra reativada.");
    await recarregar();
  }

  const paraForm = (r: RegraNaTela): Form => ({
    id: r.id, quemTipo: r.quemTipo, usuarioId: r.usuarioId ?? "", cargoId: r.cargoId ?? "", papel: r.papel, sobreTipo: r.sobreTipo,
    categoria: r.categoria ?? "", servicoId: r.servicoId ?? "", base: r.base, valor: String(r.valor).replace(".", ","),
    divisao: r.divisao ?? "IGUAL", divisaoCargos: Object.fromEntries(Object.entries(r.divisaoCargos ?? {}).map(([k, v]) => [k, String(v).replace(".", ",")])),
    tipoContrato: r.tipoContrato ?? "", meses: String(r.meses ?? MESES_PADRAO),
  });

  /** Cria o teto, ou edita (valor/alvo) o que já existe — PATCH /api/comissoes/tetos/[id] (auditoria 05/12, C8) */
  async function salvarTeto() {
    if (!teto) return;
    setErroTeto(null); setSalvandoTeto(true);
    try {
      const r = await fetch(teto.id ? `/api/comissoes/tetos/${teto.id}` : "/api/comissoes/tetos", {
        method: teto.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quemTipo: teto.quemTipo, usuarioId: teto.usuarioId || null, cargoId: teto.cargoId || null, valor: numero(teto.valor),
          // a edição mantém a situação (o PATCH sem `ativo` grava ativo)
          ...(teto.id ? { ativo: teto.ativo ?? true } : {}),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErroTeto(d.erro ?? "Não foi possível salvar o teto. Tente de novo."); return; }
      toast(teto.id ? "Teto atualizado." : "Teto criado.");
      setTeto(null);
      await recarregar().catch(() => {});
    } catch { setErroTeto("Sem conexão: nada foi salvo. Tente de novo."); } finally { setSalvandoTeto(false); }
  }
  async function excluirTeto(t: TetoNaTela) {
    // auditoria 05/12, C8: confirma antes (grava na hora) e a falha de rede também avisa
    if (!(await confirmar({
      titulo: "Excluir o teto?",
      mensagem: `O teto de ${t.nome} sai dos próximos fechamentos. O que já passou para o mês seguinte continua lá.`,
      confirmarTexto: "Excluir teto", perigo: true,
    }))) return;
    try {
      const r = await fetch(`/api/comissoes/tetos/${t.id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível excluir o teto. Tente de novo.", "erro"); return; }
      toast("Teto excluído.");
      if (teto?.id === t.id) setTeto(null);
      await recarregar().catch(() => {});
    } catch { toast("Sem conexão: o teto não foi excluído. Tente de novo.", "erro"); }
  }
  const editarTeto = (t: TetoNaTela) => {
    setErroTeto(null);
    setTeto({ id: t.id, ativo: t.ativo, quemTipo: t.quemTipo, usuarioId: t.usuarioId ?? "", cargoId: t.cargoId ?? "", valor: String(t.valor).replace(".", ",") });
  };
  const alternarTipoRetorno = (id: string) => setConfig((c) => ({ ...c, tiposRetorno: c.tiposRetorno.includes(id) ? c.tiposRetorno.filter((x) => x !== id) : [...c.tiposRetorno, id] }));
  const nomeDoCargo = (id: string) => dados.opcoes.cargos.find((c) => c.id === id)?.nome ?? "Cargo";
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  /** COM-1.2: o contrato tem as bases dele (e é do vendedor); sair de "Contratos" volta à base da venda */
  const mudarSobre = (sobre: Sobre) => setForm((f) => {
    if (!f) return f;
    if (sobre === "CONTRATOS") return { ...f, sobreTipo: sobre, papel: "VENDEDOR", base: ehBaseDeContrato(f.base) ? f.base : "PERC_MENSALIDADE" };
    return { ...f, sobreTipo: sobre, base: ehBaseDeContrato(f.base) ? "PERC_VENDA" : f.base };
  });

  const ROTULO_PAPEL_TELA: Record<Papel, string> = { VENDEDOR: "Vendedor", EXECUTOR: "Técnico que executou", RESPONSAVEL: "Responsável" };
  const ROTULO_SOBRE_TELA: Record<Sobre, string> = { TODOS_SERVICOS: "Serviços (todos)", CATEGORIA: "Uma categoria de serviço", SERVICO: "Um serviço", PECAS: "Peças", CONTRATOS: "Contratos" };
  const gatilho = { quando: dados.config.quando, executorQuando: dados.config.executorQuando };
  const nomesDoForm = (f: Form) => ({
    pessoa: dados.opcoes.pessoas.find((p) => p.id === f.usuarioId)?.nome ?? null,
    cargo: dados.opcoes.cargos.find((c) => c.id === f.cargoId)?.nome ?? null,
    servico: dados.opcoes.servicos.find((x) => x.id === f.servicoId)?.nome ?? null,
  });
  /** A frase da regra que está sendo montada (a mesma da lista) */
  const fraseDoForm = (f: Form) => fraseDaRegra({
    id: f.id ?? "", quemTipo: f.quemTipo, usuarioId: f.usuarioId || null, cargoId: f.cargoId || null, papel: f.papel, sobreTipo: f.sobreTipo,
    categoria: f.categoria || null, servicoId: f.servicoId || null, base: f.base, valor: numero(f.valor) || 0, divisao: f.divisao, divisaoCargos: null,
    tipoContrato: (f.tipoContrato || null) as RegraComissao["tipoContrato"], meses: f.meses.trim() === "" ? MESES_PADRAO : Number(f.meses),
  } as RegraComissao, nomesDoForm(f), gatilho);
  /** "Mais opções" abre sozinho quando a regra já usa alguma delas */
  const usaMaisOpcoes = (f: Form) => f.quemTipo !== "TODOS" || (f.papel === "EXECUTOR" && f.divisao !== "IGUAL")
    || (f.sobreTipo === "CONTRATOS" && !!f.tipoContrato) || (f.base === "PERC_MENSALIDADE" && f.meses !== String(MESES_PADRAO));
  const abrirRegra = (f: Form) => { setErro(null); setMaisOpcoes(usaMaisOpcoes(f)); setForm(f); };
  const pagamento = resumoDoPagamento({ ...dados.config, renovacaoGera: !!dados.config.renovacaoGera }, temExecutor, dados.tetos.length);
  const rotuloValor = (f: Form) => f.base === "FIXO_CONTRATO" ? "Valor no fechamento (R$)" : f.base === "PERC_MENSALIDADE" ? "Percentual da mensalidade (%)"
    : f.base === "FIXO_ITEM" ? (f.papel === "EXECUTOR" ? "Valor por equipamento atendido (R$)" : "Valor por item (R$)") : "Percentual (%)";

  return (
    <div className="space-y-4" data-tela-comissoes>
      <section className="card-padded space-y-3" data-regras-comissao>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-ink">Regras</h2>
            <Dica rotulo="Qual regra vale" texto={DICA_PRECEDENCIA} />
          </div>
          <Button type="button" onClick={() => abrirRegra({ ...VAZIO })} data-nova-regra><Plus className="w-4 h-4" /> Nova regra</Button>
        </div>

        {dados.regras.length === 0 ? (
          <PrimeiraVez frase="Nenhuma regra cadastrada." texto="Sem regra, ninguém ganha comissão e nada de comissão aparece no sistema." data-sem-regras />
        ) : (
          <ul className="divide-y divide-surface-border -mx-1" data-lista-regras>
            {dados.regras.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-1 py-2.5" data-regra={r.id} data-regra-ativa={r.ativo ? "sim" : "nao"}>
                <button type="button" onClick={() => abrirRegra(paraForm(r))} className="flex-1 min-w-0 text-left group" data-abrir-regra>
                  <p className={cn("text-sm text-ink group-hover:text-primary-700", !r.ativo && "text-ink-muted line-through decoration-ink-subtle/50")} data-frase>
                    {fraseDaRegra(r, r.nomes, gatilho)}
                  </p>
                  {(r.papel === "EXECUTOR" || !r.ativo) && (
                    <p className="text-xs text-ink-muted">
                      {r.papel === "EXECUTOR" && (
                        <span data-divisao-regra>Divisão: {ROTULO_DIVISAO[r.divisao ?? "IGUAL"].toLowerCase()}{r.divisao === "POR_CARGO" && r.divisaoCargos
                          ? ` (${Object.entries(r.divisaoCargos).map(([c, v]) => `${nomeDoCargo(c)} ${String(v).replace(".", ",")}%`).join(" · ")})` : ""}</span>
                      )}
                      {!r.ativo && <span className="ml-1 font-semibold">· Inativa</span>}
                    </p>
                  )}
                </button>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button type="button" onClick={() => abrirRegra(paraForm(r))} data-editar-regra
                    className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2 rounded text-ink-muted hover:text-primary-700 hover:bg-primary-50" aria-label="Editar regra" title="Editar">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => alternar(r)} data-alternar-regra
                    className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2 rounded text-ink-muted hover:text-ink hover:bg-surface-alt"
                    aria-label={r.ativo ? "Inativar regra" : "Reativar regra"} title={r.ativo ? "Inativar" : "Reativar"}>
                    {r.ativo ? <PowerOff className="w-4 h-4" /> : <Power className="w-4 h-4" />}
                  </button>
                  <ExcluirRegistro tipo="regra-comissao" id={r.id} nome={fraseDaRegra(r, r.nomes, gatilho)} aoExcluir={() => { if (form?.id === r.id) setForm(null); void recarregar(); }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Pagamento: o resumo; mudar abre a gaveta */}
      <section className="card-padded space-y-3" data-resumo-pagamento>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h2 className="text-sm font-semibold text-ink">Pagamento</h2>
            <Dica rotulo="Pagamento" texto={DICA_QUANDO} />
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => setConfigAberta(true)} data-alterar-config><Settings2 className="w-4 h-4" aria-hidden /> Alterar</Button>
        </div>
        <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm">
          {pagamento.map((l) => (
            <div key={l.rotulo} className="contents" data-linha-pagamento={l.rotulo}>
              <dt className="text-ink-muted">{l.rotulo}</dt>
              <dd className="text-ink">{l.valor}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Drawer aberto={configAberta} onFechar={() => setConfigAberta(false)} titulo="Pagamento das comissões" largura="w-full sm:max-w-xl"
        rodape={<>
          <VoltarAoPadrao fica="Os tipos de OS de retorno e os tetos ficam como estão." aplicar={() => {
            setConfig((c) => ({
              ...c, quando: PADRAO_COMISSOES.comissaoQuando, liquidaImpostos: PADRAO_COMISSOES.comissaoLiquidaImpostos,
              vencimento: { tipo: PADRAO_COMISSOES.comissaoVencimentoTipo, dia: PADRAO_COMISSOES.comissaoVencimentoDia },
              executorQuando: PADRAO_COMISSOES.comissaoExecutorQuando, retornoDias: PADRAO_COMISSOES.comissaoRetornoDias, renovacaoGera: PADRAO_COMISSOES.comissaoRenovacaoGera,
            }));
            setDiaTexto(String(PADRAO_COMISSOES.comissaoVencimentoDia));
          }} />
          <Button type="button" variant="secondary" onClick={() => setConfigAberta(false)}>Fechar</Button>
          <Button type="button" onClick={salvarConfig} disabled={!mudou || !diaOk || !retornoOk} loading={salvandoConfig} data-salvar-config-comissao>Salvar</Button>
        </>}>
        <div className="space-y-6" data-config-comissoes>
          <div className="space-y-3">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-ink">Vendedor</h3>
              <Dica rotulo="Quando a comissão do vendedor fica devida" texto={DICA_QUANDO} />
            </div>
            <FormField label="Liberar a comissão">
              <Select value={config.quando} onChange={(e) => setConfig((c) => ({ ...c, quando: e.target.value as Quando }))} data-comissao-quando>
                {QUANDO.map((q) => <option key={q} value={q}>{ROTULO_QUANDO[q]}{q === "RECEBIMENTO" ? " (padrão)" : ""}</option>)}
              </Select>
            </FormField>
            <ToggleSwitch checked={config.liquidaImpostos} onChange={(v) => setConfig((c) => ({ ...c, liquidaImpostos: v }))}
              label="Base líquida de impostos" dica="Calcula a % sobre a venda sem o ISS (o padrão é o valor com desconto)." />
          </div>

          <div className="border-t border-surface-border pt-4 space-y-2" data-vencimento-comissao>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-ink">Vencimento</h3>
              <Dica rotulo="Vencimento do pagamento" texto={DICA_VENCIMENTO} />
            </div>
            <div className="grid grid-cols-[1fr_6rem] gap-3 max-w-md">
              <FormField label="Vence no mês seguinte">
                <Select value={config.vencimento.tipo} data-vencimento-tipo
                  onChange={(e) => setConfig((c) => ({ ...c, vencimento: { ...c.vencimento, tipo: e.target.value as VencimentoTipo } }))}>
                  {VENCIMENTO_TIPOS.map((t) => <option key={t} value={t}>{ROTULO_VENCIMENTO_TIPO[t]}</option>)}
                </Select>
              </FormField>
              <FormField label={config.vencimento.tipo === "DIA_UTIL" ? "Dia útil" : "Dia"} error={diaOk ? undefined : `De 1 a ${maxDia}.`}>
                <Input value={diaTexto} onChange={(e) => setDiaTexto(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" data-vencimento-dia error={!diaOk} />
              </FormField>
            </div>
            {diaOk && <p className="text-xs text-ink-muted" data-vencimento-resumo>{descricaoDoVencimento({ tipo: config.vencimento.tipo, dia: diaNum })}{config.vencimento.tipo === "DIA_UTIL" && diaNum === 5 ? " (padrão)" : ""}.</p>}
          </div>

          {/* COM-2: o técnico (Executor) */}
          <div className="border-t border-surface-border pt-4 space-y-3" data-config-executor>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-ink">Técnico</h3>
              <Dica rotulo="Comissão do técnico" texto={DICA_EXECUTOR_GARANTIA} />
            </div>
            {!temExecutor && <p className="text-xs text-ink-muted" data-sem-regra-executor>Vale quando houver uma regra para o técnico que executou.</p>}
            <div className="grid sm:grid-cols-2 gap-4">
              <FormField label="Liberar a comissão do técnico">
                <Select value={config.executorQuando} onChange={(e) => setConfig((c) => ({ ...c, executorQuando: e.target.value as QuandoExecutor }))} data-comissao-executor-quando>
                  {QUANDO_EXECUTOR.map((q) => <option key={q} value={q}>{ROTULO_QUANDO_EXECUTOR[q]}{q === "CONCLUSAO_OS" ? " (padrão)" : ""}</option>)}
                </Select>
              </FormField>
              <FormField label="Prazo do retorno (dias)" dica={DICA_RETORNO} error={retornoOk ? undefined : MSG_PRAZO_RETORNO}>
                <Input value={String(config.retornoDias)} inputMode="numeric" maxLength={3} data-comissao-retorno-dias error={!retornoOk}
                  onChange={(e) => setConfig((c) => ({ ...c, retornoDias: Math.min(RETORNO_DIAS_MAX, Number(e.target.value.replace(/\D/g, "")) || 0) }))} />
              </FormField>
            </div>
            <fieldset className="space-y-2" data-tipos-retorno>
              <legend className="text-xs font-medium text-ink-muted flex items-center gap-1">Tipos de OS que contam como retorno
                <Dica rotulo="Tipos de OS de retorno" texto="A mesma lista do Desempenho: mudar aqui muda lá." />
              </legend>
              {dados.opcoes.tiposOs.length === 0 ? <PrimeiraVez compacto frase="Nenhum tipo de OS cadastrado." /> : (
                <div className="flex flex-wrap gap-2">
                  {dados.opcoes.tiposOs.map((t) => {
                    const sel = config.tiposRetorno.includes(t.id);
                    return (
                      <button key={t.id} type="button" onClick={() => alternarTipoRetorno(t.id)} aria-pressed={sel} data-tipo-retorno={t.id}
                        className={cn("min-h-[36px] px-3 rounded-full text-sm border", sel ? "bg-primary-500 border-primary-500 text-white" : "bg-white border-surface-border text-ink-muted hover:border-primary-300")}>
                        {t.nome}{t.ativo === false && " (inativo)"}
                      </button>
                    );
                  })}
                </div>
              )}
              {config.retornoDias > 0 && config.tiposRetorno.length === 0 && (
                <p className="text-xs text-atencao-texto" data-retorno-desligado>Sem tipo marcado, a revisão de retorno fica desligada.</p>
              )}
              {(mudouRetorno || mudouTipos) && <p className="text-xs text-atencao-texto" data-retorno-passado>{AVISO_RETORNO_PASSADO}</p>}
            </fieldset>
          </div>

          {/* COM-1.2: o contrato */}
          <div className="border-t border-surface-border pt-4 space-y-2" data-config-contrato>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-ink">Contratos</h3>
              <Dica rotulo="Comissão sobre contrato" texto={DICA_CONTRATO} />
            </div>
            <div data-renovacao-gera>
              <ToggleSwitch checked={config.renovacaoGera} onChange={(v) => setConfig((c) => ({ ...c, renovacaoGera: v }))}
                label="Renovação também gera" dica="Quando o contrato é renovado, a comissão começa um ciclo novo. Desligado: só o fechamento gera." />
            </div>
          </div>

          {/* Teto mensal: grava na hora (não depende do Salvar) */}
          <div className="border-t border-surface-border pt-4 space-y-3" data-tetos-comissao>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold text-ink">Teto mensal</h3>
                <Dica rotulo="Teto mensal" texto={DICA_TETO} />
              </div>
              {!teto && (
                <Button type="button" variant="ghost" size="sm" onClick={() => { setErroTeto(null); setTeto({ quemTipo: "PESSOA", usuarioId: "", cargoId: "", valor: "" }); }} data-novo-teto>
                  <Plus className="w-4 h-4" /> Novo teto
                </Button>
              )}
            </div>
            {dados.tetos.length === 0 ? <PrimeiraVez compacto frase="Nenhum teto cadastrado." texto="Sem teto, a comissão do mês é paga inteira." data-sem-tetos /> : (
              <ul className="divide-y divide-surface-border border border-surface-border rounded-lg" data-lista-tetos>
                {dados.tetos.map((t) => (
                  <li key={t.id} className="px-3 py-1.5 flex items-center justify-between gap-2" data-teto={t.id}>
                    <span className="text-sm text-ink">{t.nome} <span className="text-xs text-ink-muted">({t.quemTipo === "PESSOA" ? "pessoa" : "cargo"})</span></span>
                    <span className="flex items-center gap-1">
                      <span className="text-sm tabular-nums text-ink">{t.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
                      <button type="button" onClick={() => editarTeto(t)} aria-label={`Editar o teto de ${t.nome}`} title="Editar" data-editar-teto
                        className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2 rounded text-ink-muted hover:text-primary-700 hover:bg-primary-50">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => excluirTeto(t)} aria-label={`Excluir o teto de ${t.nome}`} title="Excluir" data-excluir-teto
                        className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2 rounded text-ink-muted hover:text-atrasado hover:bg-atrasado-claro">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {teto && (
              <div className="rounded-lg border border-surface-border p-3 space-y-3" data-form-teto>
                <div className="grid sm:grid-cols-[8rem_1fr_8rem] gap-3">
                  <FormField label="Para">
                    <Select value={teto.quemTipo} onChange={(e) => setTeto((x) => (x ? { ...x, quemTipo: e.target.value as FormTeto["quemTipo"] } : x))} data-teto-quem>
                      <option value="PESSOA">Uma pessoa</option>
                      <option value="CARGO">Um cargo</option>
                    </Select>
                  </FormField>
                  {teto.quemTipo === "PESSOA" ? (
                    <FormField label="Pessoa" required>
                      <Select value={teto.usuarioId} onChange={(e) => setTeto((x) => (x ? { ...x, usuarioId: e.target.value } : x))} placeholder="Escolha" data-teto-pessoa>
                        {dados.opcoes.pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                      </Select>
                    </FormField>
                  ) : (
                    <FormField label="Cargo" required>
                      <Select value={teto.cargoId} onChange={(e) => setTeto((x) => (x ? { ...x, cargoId: e.target.value } : x))} placeholder="Escolha" data-teto-cargo>
                        {dados.opcoes.cargos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                      </Select>
                    </FormField>
                  )}
                  <FormField label="Por mês (R$)" required>
                    <Input value={teto.valor} onChange={(e) => setTeto((x) => (x ? { ...x, valor: e.target.value } : x))} inputMode="decimal" placeholder="1.500,00" data-teto-valor />
                  </FormField>
                </div>
                {erroTeto && <p ref={aVista} role="alert" className="text-sm text-atrasado-texto" data-erro-teto>{erroTeto}</p>}
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setTeto(null)}>Cancelar</Button>
                  <Button type="button" size="sm" onClick={salvarTeto} loading={salvandoTeto} data-salvar-teto>{teto.id ? "Salvar teto" : "Criar teto"}</Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </Drawer>

      <Drawer aberto={!!form} onFechar={() => setForm(null)} titulo={form?.id ? "Editar regra" : "Nova regra"} largura="w-full sm:max-w-lg"
        rodape={<>
          <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancelar</Button>
          <Button type="button" onClick={salvarRegra} loading={salvando} data-salvar-regra>{form?.id ? "Salvar" : "Criar regra"}</Button>
        </>}>
        {form && (
          <div className="space-y-4" data-form-regra>
            <p className="text-sm text-ink bg-surface-alt border border-surface-border rounded-lg px-3 py-2" data-frase-regra aria-live="polite">{fraseDoForm(form)}</p>
            <FormField label="Quem recebe" required>
              <Select value={form.papel} onChange={(e) => set("papel", e.target.value as Papel)} data-campo-papel>
                {PAPEIS_ATIVOS.map((p) => (
                  <option key={p} value={p} disabled={form.sobreTipo === "CONTRATOS" && p !== "VENDEDOR"}>{ROTULO_PAPEL_TELA[p]}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Sobre" required>
              <Select value={form.sobreTipo} onChange={(e) => mudarSobre(e.target.value as Sobre)} data-campo-sobre>
                {SOBRE.map((x) => <option key={x} value={x}>{ROTULO_SOBRE_TELA[x]}</option>)}
              </Select>
            </FormField>
            {form.sobreTipo === "CATEGORIA" && (
              <FormField label="Categoria de serviço" required dica="A categoria fica no cadastro do serviço.">
                <Input value={form.categoria} onChange={(e) => set("categoria", e.target.value)} list="categorias-servico" maxLength={60} data-campo-categoria />
                <datalist id="categorias-servico">{dados.opcoes.categorias.map((c) => <option key={c} value={c} />)}</datalist>
              </FormField>
            )}
            {form.sobreTipo === "SERVICO" && (
              <FormField label="Serviço" required>
                <Select value={form.servicoId} onChange={(e) => set("servicoId", e.target.value)} placeholder="Escolha" data-campo-servico>
                  {dados.opcoes.servicos.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                </Select>
              </FormField>
            )}
            <div className="grid grid-cols-[7rem_1fr] gap-3">
              <FormField label={rotuloValor(form)} required>
                <Input value={form.valor} onChange={(e) => set("valor", e.target.value)} inputMode="decimal"
                  placeholder={form.base === "FIXO_ITEM" ? "15,00" : form.base === "FIXO_CONTRATO" ? "200,00" : "5"} data-campo-valor />
              </FormField>
              <FormField label="Calculado como" required hint={form.base === "PERC_LUCRO" ? "Calculado no servidor com o custo; o vendedor vê só o valor." : undefined}>
                <Select value={form.base} onChange={(e) => set("base", e.target.value as Base)} data-campo-base>
                  {BASES.filter((b) => ehBaseDeContrato(b) === (form.sobreTipo === "CONTRATOS")).map((b) => <option key={b} value={b}>{ROTULO_BASE[b]}</option>)}
                </Select>
              </FormField>
            </div>

            {/* Mais opções: ficam na página (recolhidas) para a regra salva com elas abrir já aberta */}
            <div className="border-t border-surface-border pt-3">
              <button type="button" onClick={() => setMaisOpcoes((v) => !v)} aria-expanded={maisOpcoes} aria-controls="regra-mais-opcoes"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary-700 hover:underline" data-mais-opcoes>
                Mais opções <ChevronDown className={cn("w-4 h-4 transition-transform", maisOpcoes && "rotate-180")} aria-hidden />
              </button>
              <div id="regra-mais-opcoes" hidden={!maisOpcoes} className="space-y-4 pt-3" data-regra-avancado>
                <div className="grid sm:grid-cols-2 gap-4">
                  <FormField label="Para quem" dica="Todos = qualquer pessoa no papel escolhido. Uma regra de pessoa vence a do cargo, que vence a de todos.">
                    <Select value={form.quemTipo} onChange={(e) => set("quemTipo", e.target.value as Quem)} data-campo-quem>
                      {QUEM.map((q) => <option key={q} value={q}>{q === "TODOS" ? "Todos" : q === "PESSOA" ? "Uma pessoa" : "Um cargo"}</option>)}
                    </Select>
                  </FormField>
                  {form.quemTipo === "PESSOA" && (
                    <FormField label="Pessoa" required>
                      <Select value={form.usuarioId} onChange={(e) => set("usuarioId", e.target.value)} placeholder="Escolha" data-campo-pessoa>
                        {dados.opcoes.pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                      </Select>
                    </FormField>
                  )}
                  {form.quemTipo === "CARGO" && (
                    <FormField label="Cargo" required>
                      <Select value={form.cargoId} onChange={(e) => set("cargoId", e.target.value)} placeholder="Escolha" data-campo-cargo>
                        {dados.opcoes.cargos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                      </Select>
                    </FormField>
                  )}
                  {form.sobreTipo === "CONTRATOS" && (
                    <FormField label="Tipo de contrato" dica="Um tipo vence “Todos os contratos”.">
                      <Select value={form.tipoContrato} onChange={(e) => set("tipoContrato", e.target.value)} data-campo-tipo-contrato>
                        <option value="">Todos os contratos</option>
                        {TIPOS_CONTRATO.map((t) => <option key={t} value={t}>{ROTULO_TIPO_CONTRATO[t]}</option>)}
                      </Select>
                    </FormField>
                  )}
                  {form.base === "PERC_MENSALIDADE" && (
                    <FormField label="Durante os primeiros (meses)" required dica={DICA_MESES}
                      hint={/^\d+$/.test(form.meses.trim()) && Number(form.meses) <= MESES_MAX ? `A comissão vale ${textoDosMeses(Number(form.meses))}.` : `De 0 a ${MESES_MAX}.`}>
                      <Input value={form.meses} onChange={(e) => set("meses", e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" maxLength={3} data-campo-meses />
                    </FormField>
                  )}
                  {form.papel === "EXECUTOR" && (
                    <FormField label="Dividir entre os técnicos" dica={DICA_DIVISAO}>
                      <Select value={form.divisao} onChange={(e) => set("divisao", e.target.value as Divisao)} data-campo-divisao>
                        {DIVISOES.map((d) => <option key={d} value={d}>{ROTULO_DIVISAO[d]}</option>)}
                      </Select>
                    </FormField>
                  )}
                </div>
                {form.papel === "EXECUTOR" && form.divisao === "POR_CARGO" && (
                  <fieldset className="space-y-2" data-divisao-cargos>
                    <legend className="text-xs font-medium text-ink-muted">% de cada cargo (conta só quem estiver na atividade)</legend>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {dados.opcoes.cargos.map((c) => (
                        <label key={c.id} className="text-xs text-ink-muted space-y-1"><span className="block truncate">{c.nome}</span>
                          <Input value={form.divisaoCargos[c.id] ?? ""} inputMode="decimal" placeholder="0" aria-label={`% do cargo ${c.nome}`} data-divisao-cargo={c.id}
                            onChange={(e) => set("divisaoCargos", { ...form.divisaoCargos, [c.id]: e.target.value })} />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
              </div>
            </div>
            {erro && <p ref={aVista} role="alert" className="text-sm text-atrasado-texto" data-erro-regra>{erro}</p>}
          </div>
        )}
      </Drawer>
    </div>
  );
}
