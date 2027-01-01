"use client";

import { aVista } from "@/components/ui/a-vista";
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, Check, ChevronDown, ChevronUp, CircleCheck, CreditCard, Database, DollarSign, FileUp, Landmark, LineChart, PiggyBank, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { BuscaSelect } from "@/components/ui/busca-select";
import { FormField } from "@/components/ui/form-field";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { salvarCadastro, type ItemCadastroTela } from "@/components/cadastros/salvar-cadastro";
import { BANCOS, CODIGO_INTER, bancoDoCodigo, rotuloBanco } from "@/lib/financeiro/bancos";
import {
  BANDEIRAS, FRASE_TIPO, inicioPeloExtrato, MODALIDADES, podeComecarPeloExtrato, ROTULO_BANDEIRA, ROTULO_MODALIDADE, ROTULO_TIPO, TIPOS_DESTAQUE, TIPOS_OUTRAS,
  AGENCIA_MAX, errosDoSaldo, errosDosDados, limparAgencia, limparParaTipo, resumoDosDados, rotuloNome, tipoSugerido, type TipoConta,
} from "@/lib/financeiro/contas-financeiras";
import { lerOfx, MAX_BYTES_OFX, MSG_OFX, textoDoOfx } from "@/lib/financeiro/ofx";
import { LogoBanco } from "@/components/financeiro/logo-banco";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";

type Boleto = { tom: TomStatus; texto: string } | null;
type Passo = 1 | 2 | 3;

/** As contas que podem pagar a fatura do cartão (as da empresa) */
export interface ContaParaCartao { id: string; nome: string; tipo: string | null; ativo: boolean }

export interface EditorContaFinanceiraProps {
  item: ItemCadastroTela | null;
  aberto: boolean;
  onFechar: () => void;
  onSalvo: (item: ItemCadastroTela) => void;
  /** Mudou algo fora do Salvar (Emite boleto): a tela se atualiza */
  aoMudarFora?: () => void;
  contas: ContaParaCartao[];
  /** "AAAA-MM-DD" (Brasília): a data de início vai até hoje */
  hoje: string;
  /** "saldo": abre direto no passo 3 (Ações da conta › Editar saldo inicial da conta) */
  foco?: "saldo";
}

const ICONE: Record<TipoConta, ComponentType<{ className?: string }>> = {
  CORRENTE: Landmark, CAIXINHA: Wallet, CARTAO_CREDITO: CreditCard, INVESTIMENTO: LineChart,
  POUPANCA: PiggyBank, RECEBIMENTO: DollarSign, APLICACAO_AUTOMATICA: Database, OUTRAS: Banknote,
};

/** Cartão com fatura em aberto começa negativo, como no Conta Azul */
const DICA_SALDO_DO_CARTAO = "Se o cartão deve, use o menos: -250,00";
const texto = (v: unknown) => (v == null ? "" : String(v));
const numeroOuNulo = (v: unknown) => (v == null || v === "" ? null : Number(v));

/**
 * Cadastrar conta financeira (docs/fluxo-extrato/proposta.md, Parte 6): os três passos do Conta Azul, um abaixo do
 * outro. O passo feito fecha, mostra o que foi escolhido e "Editar"; Salvar só acende no fim. A regra e as mensagens
 * são as de lib/financeiro/contas-financeiras.ts (o servidor confere de novo). Na conta que já existe: Emite boleto.
 */
export function EditorContaFinanceira({ item, aberto, onFechar, onSalvo, aoMudarFora, contas, hoje, foco }: EditorContaFinanceiraProps) {
  const { pode } = usePermissoes();
  const podeConfigurarBanco = pode("configuracoes", "gerenciar");
  const podeImportar = pode("financeiro", "conciliar");
  const router = useRouter();
  const inputOfx = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<TipoConta | null>(null);
  const [nome, setNome] = useState("");
  const [codigoBanco, setCodigoBanco] = useState("");
  const [agencia, setAgencia] = useState("");
  const [conta, setConta] = useState("");
  const [modalidade, setModalidade] = useState<string>("PJ");
  const [padrao, setPadrao] = useState(false);
  const [cartaoFinal, setCartaoFinal] = useState("");
  const [cartaoBandeira, setCartaoBandeira] = useState("");
  const [contaPagamentoId, setContaPagamentoId] = useState("");
  const [diaFechamento, setDiaFechamento] = useState("");
  const [diaVencimento, setDiaVencimento] = useState("");
  const [saldoInicial, setSaldoInicial] = useState<number | null>(null);
  const [saldoInicialEm, setSaldoInicialEm] = useState("");
  const [aberto1, setAberto1] = useState<Passo | null>(1);
  const [feitos, setFeitos] = useState<Set<Passo>>(new Set());
  const [boleto, setBoleto] = useState<Boleto>(null);
  const [erro, setErro] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [ligando, setLigando] = useState(false);
  // Passo 3 da conta nova em banco: começar pelo extrato (.OFX) ou sem extrato
  const [forma, setForma] = useState<"IMPORTAR" | "SEM_EXTRATO" | null>(null);
  const [extrato, setExtrato] = useState<{ arquivo: File; linhas: number; comSaldo: boolean } | null>(null);
  const escolheForma = !item && podeImportar && podeComecarPeloExtrato(tipo);

  useEffect(() => {
    if (!aberto) return;
    // conta antiga sem tipo: já vem com o tipo sugerido (corrente se tem banco, senão outras)
    // conta nova: Conta corrente já marcada, como no Conta Azul
    const t = item ? tipoSugerido({ tipo: item.tipo, codigoBanco: item.codigoBanco }) : "CORRENTE";
    setErro(""); setErros({}); setForma(null); setExtrato(null);
    setTipo(t); setNome(texto(item?.nome)); setCodigoBanco(texto(item?.codigoBanco));
    setAgencia(limparAgencia(texto(item?.agencia))); // conta antiga com "1234-5" ou letras: abre já limpa
    setConta(texto(item?.conta));
    setModalidade(texto(item?.modalidade) || "PJ"); setPadrao(item?.padrao === true);
    setCartaoFinal(texto(item?.cartaoFinal)); setCartaoBandeira(texto(item?.cartaoBandeira)); setContaPagamentoId(texto(item?.contaPagamentoId));
    setDiaFechamento(texto(item?.diaFechamento)); setDiaVencimento(texto(item?.diaVencimento));
    setSaldoInicial(item?.saldoInicial == null ? null : Number(item.saldoInicial));
    // Conta nova: começa hoje (o caso de quem está começando); quem vai lançar o passado troca a data
    setSaldoInicialEm(typeof item?.saldoInicialEm === "string" ? item.saldoInicialEm.slice(0, 10) : item ? "" : hoje);
    setBoleto((item?.boleto as Boleto) ?? null);
    // Conta nova: começa no passo 1. Conta existente: feitos os passos que já estão completos, aberto o dos dados
    // (ou o saldo, pelo atalho); se falta algo nos dados (conta antiga), abre nele
    if (!item || !t) { setFeitos(new Set()); setAberto1(1); return; }
    const dadosOk = Object.keys(errosDosDados({ ...item, agencia: limparAgencia(texto(item.agencia)), tipo: t, modalidade: texto(item.modalidade) || "PJ" })).length === 0;
    setFeitos(new Set<Passo>(dadosOk ? [1, 2, 3] : [1]));
    setAberto1(!dadosOk ? 2 : foco === "saldo" ? 3 : 2);
  }, [aberto, item, foco, hoje]);

  // Cada banco com o selo dele (components/financeiro/logo-banco), como na lista de contas
  const opcoesBanco = useMemo(() => BANCOS.map((b) => ({
    value: b.codigo, label: rotuloBanco(b), icone: <LogoBanco codigoBanco={b.codigo} banco={b.nome} />,
  })), []);
  const opcoesPagamento = useMemo(() => contas
    .filter((c) => c.id !== item?.id && c.tipo !== "CARTAO_CREDITO" && (c.ativo || c.id === contaPagamentoId))
    .map((c) => ({ value: c.id, label: c.ativo ? c.nome : `${c.nome} (inativa)` })), [contas, item?.id, contaPagamentoId]);
  const bancoAntigo = !codigoBanco && typeof item?.banco === "string" && item.banco.trim() ? item.banco.trim() : null;

  const dados = () => ({
    tipo, nome: nome.trim(), codigoBanco: codigoBanco || null, agencia: agencia.trim() || null, conta: conta.trim() || null,
    modalidade: modalidade || null, padrao, cartaoFinal: cartaoFinal.trim() || null, cartaoBandeira: cartaoBandeira || null,
    contaPagamentoId: contaPagamentoId || null, diaFechamento: numeroOuNulo(diaFechamento.trim()), diaVencimento: numeroOuNulo(diaVencimento.trim()),
  });
  const saldoOk = Object.keys(errosDoSaldo({ saldoInicial, saldoInicialEm }, hoje)).length === 0;
  const formaOk = !escolheForma || forma === "SEM_EXTRATO" || (forma === "IMPORTAR" && !!extrato);
  const podeSalvar = feitos.has(1) && feitos.has(2) && formaOk && saldoOk && !salvando;

  /** Lê o extrato aqui mesmo, só para sugerir a data e o saldo; quem grava as linhas é o importar, depois de salvar */
  async function escolherExtrato(arquivo: File | null) {
    if (!arquivo) return;
    setErro(""); setExtrato(null);
    if (arquivo.size > MAX_BYTES_OFX) { setErro(MSG_OFX.grande); return; }
    const r = lerOfx(textoDoOfx(new Uint8Array(await arquivo.arrayBuffer())));
    if (!r.ok) { setErro(r.erro); return; }
    if (!r.extrato.linhas.length) { setErro(MSG_OFX.vazio); return; }
    const inicio = inicioPeloExtrato(r.extrato);
    setExtrato({ arquivo, linhas: r.extrato.linhas.length, comSaldo: inicio.saldo !== null });
    if (inicio.dia) setSaldoInicialEm(inicio.dia);
    setSaldoInicial(inicio.saldo);
    setFeitos((f) => new Set([...f, 3]));
  }

  function marcarFeito(p: Passo, proximo: Passo | null) {
    setFeitos((f) => new Set([...f, p]));
    setAberto1(proximo && !feitos.has(proximo) ? proximo : null);
  }
  function continuar1() {
    if (!tipo) { setErros({ tipo: "Escolha o tipo de conta." }); return; }
    setErros({});
    marcarFeito(1, 2);
  }
  function continuar2() {
    const e = errosDosDados(dados());
    setErros(e);
    if (Object.keys(e).length) return;
    marcarFeito(2, 3);
  }
  function editarPasso(p: Passo) {
    setAberto1(p);
    // Trocar o tipo refaz os dados: o passo 2 volta a pedir Continuar
    if (p === 1) setFeitos((f) => new Set([...f].filter((x) => x !== 1)));
  }
  function escolherTipo(t: TipoConta) {
    if (t !== tipo) setFeitos((f) => new Set([...f].filter((x) => x !== 2)));
    setTipo(t); setErros({});
  }

  async function salvar() {
    if (!tipo) return;
    const e = { ...errosDosDados(dados()), ...errosDoSaldo({ saldoInicial, saldoInicialEm }, hoje) };
    setErros(e);
    if (Object.keys(e).length) { setAberto1(e.saldoInicial || e.saldoInicialEm ? 3 : 2); return; }
    setSalvando(true); setErro("");
    const corpo = limparParaTipo(tipo, { ...dados(), saldoInicial, saldoInicialEm });
    const r = await salvarCadastro("contas-bancarias", item?.id ?? null, corpo, item);
    if (r.ok && escolheForma && forma === "IMPORTAR" && extrato) {
      // A conta já existe: se o extrato não entrar, a pessoa cai na conta com a janela de importar aberta
      const envio = new FormData();
      envio.set("contaId", String(r.item.id)); envio.set("arquivo", extrato.arquivo);
      const imp = await fetch("/api/financeiro/conciliacao/importar", { method: "POST", body: envio }).catch(() => null);
      const d = await imp?.json().catch(() => null);
      if (!imp?.ok) toast(d?.erro ?? "A conta foi criada, mas o extrato não entrou. Importe de novo.", "erro");
      setSalvando(false);
      const mes = imp?.ok && typeof d?.fim === "string" ? `&mes=${d.fim.slice(0, 7)}` : "";
      // Navega antes de avisar quem abriu: o router.refresh() da lista, se vier primeiro, é descartado pelo push e a navegação
      // fica presa (a conciliação não abria e a lista não mostrava a conta)
      router.push(`/financeiro/contas-financeiras/${encodeURIComponent(String(r.item.id))}?aba=pendentes${imp?.ok ? mes : "&importar=1"}`);
      onSalvo(r.item);
      router.refresh(); // o Voltar do navegador relê a lista
      return;
    }
    setSalvando(false);
    if (!r.ok) {
      setErro(r.erro); setErros(r.campos ?? {});
      const c = Object.keys(r.campos ?? {});
      if (c.some((k) => k === "saldoInicial" || k === "saldoInicialEm")) setAberto1(3); else if (c.length) setAberto1(2);
      return;
    }
    onSalvo(r.item);
  }

  async function mudarBoleto(emite: boolean) {
    if (!item) return;
    setLigando(true); setErro("");
    try {
      const res = await fetch(`/api/contas-bancarias/${item.id}/boleto`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emite }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível mudar o boleto. Tente de novo."); return; }
      setBoleto(d.boleto ?? null);
      aoMudarFora?.();
    } catch { setErro("Sem conexão: nada mudou. Tente de novo."); } finally { setLigando(false); }
  }

  const nomeBanco = bancoDoCodigo(codigoBanco)?.nome ?? "";
  const resumo2 = resumoDosDados({ ...dados(), bancoNome: nomeBanco });
  const resumo3 = saldoInicialEm && saldoInicial != null ? `Início em ${formatarData(saldoInicialEm)} · Saldo ${formatarMoeda(saldoInicial)}` : "";

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={item ? `Editar ${item.nome}` : "Cadastrar conta financeira"} telaCheia="cartao">
      <div className="card p-4 mb-5 space-y-4" data-editor-conta-financeira>
        {erro && <div ref={aVista} role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>}
        {item && item.ativo === false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2">Conta inativa: não aparece nos lançamentos novos até ser reativada.</p>}

        <PassoCartao n={1} titulo="Escolha o tipo de conta" aberto={aberto1 === 1} feito={feitos.has(1)} resumo={tipo ? ROTULO_TIPO[tipo] : ""} onEditar={() => editarPasso(1)}>
          <div role="radiogroup" aria-label="Tipo de conta" className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              {TIPOS_DESTAQUE.map((t) => <OpcaoTipo key={t} tipo={t} marcado={tipo === t} onEscolher={escolherTipo} grande />)}
            </div>
            <p className="text-sm font-medium text-ink">Outras opções:</p>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {TIPOS_OUTRAS.map((t) => <OpcaoTipo key={t} tipo={t} marcado={tipo === t} onEscolher={escolherTipo} />)}
            </div>
            {erros.tipo && <p className="text-sm text-atrasado-texto" role="alert">{erros.tipo}</p>}
          </div>
          <Continuar onClick={continuar1} />
        </PassoCartao>

        <PassoCartao n={2} titulo="Preencha os dados" aberto={aberto1 === 2 && feitos.has(1)} feito={feitos.has(2)} resumo={resumo2} onEditar={() => feitos.has(1) && editarPasso(2)} bloqueado={!feitos.has(1)}>
          {tipo === "CORRENTE" && (
            <div className="space-y-4" data-dados-tipo="CORRENTE">
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField label="Banco" required error={erros.codigoBanco} hint={bancoAntigo ? `No cadastro antigo: “${bancoAntigo}”. Escolha na lista.` : undefined}>
                  <BuscaSelect value={codigoBanco} onChange={setCodigoBanco} options={opcoesBanco} placeholder="Selecionar banco" rotulo="Banco" atributos={{ "data-campo-banco": true }} />
                </FormField>
                <FormField label="Agência (sem dígito)" required error={erros.agencia}>
                  <Input value={agencia} onChange={(e) => setAgencia(limparAgencia(e.target.value))} inputMode="numeric" maxLength={AGENCIA_MAX} data-campo="agencia" />
                </FormField>
                <FormField label="Conta (com dígito)" required error={erros.conta}>
                  <Input value={conta} onChange={(e) => setConta(e.target.value)} data-campo="conta" />
                </FormField>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField label="Nome da conta" required error={erros.nome} hint="Dê um nome para identificar esta conta depois">
                  <Input value={nome} onChange={(e) => setNome(e.target.value)} data-campo="nome" />
                </FormField>
                <FormField label="Modalidade da conta" required error={erros.modalidade}>
                  <div role="radiogroup" aria-label="Modalidade da conta" className="flex flex-wrap gap-x-5 gap-y-2 pt-2">
                    {MODALIDADES.map((m) => (
                      <label key={m} className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
                        <input type="radio" name="modalidade" value={m} checked={modalidade === m} onChange={() => setModalidade(m)} className="accent-primary-600" />
                        {ROTULO_MODALIDADE[m]}
                      </label>
                    ))}
                  </div>
                </FormField>
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
                <input type="checkbox" checked={padrao} onChange={(e) => setPadrao(e.target.checked)} disabled={item?.ativo === false} className="accent-primary-600 w-4 h-4" data-campo="padrao" />
                Use esta conta como padrão ao criar receitas e despesas.
              </label>
            </div>
          )}
          {tipo === "CAIXINHA" && (
            <div className="grid gap-4 sm:grid-cols-3" data-dados-tipo="CAIXINHA">
              <FormField label={rotuloNome(tipo)} required error={erros.nome} hint="Dê um nome para identificar esta conta depois">
                <Input value={nome} onChange={(e) => setNome(e.target.value)} data-campo="nome" />
              </FormField>
            </div>
          )}
          {tipo === "CARTAO_CREDITO" && (
            <div className="space-y-4" data-dados-tipo="CARTAO_CREDITO">
              <div className="grid gap-4 sm:grid-cols-4">
                <FormField label="Nome do cartão" required error={erros.nome} hint="Dê um nome para identificar este cartão depois">
                  <Input value={nome} onChange={(e) => setNome(e.target.value)} data-campo="nome" />
                </FormField>
                <FormField label="Últimos 4 números do cartão" required error={erros.cartaoFinal}>
                  <Input value={cartaoFinal} onChange={(e) => setCartaoFinal(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" maxLength={4} data-campo="cartaoFinal" />
                </FormField>
                <FormField label="Bandeira do cartão" required error={erros.cartaoBandeira}>
                  <BuscaSelect value={cartaoBandeira} onChange={setCartaoBandeira} rotulo="Bandeira do cartão" placeholder="Selecionar bandeira"
                    options={BANDEIRAS.map((b) => ({ value: b, label: ROTULO_BANDEIRA[b] }))} atributos={{ "data-campo-bandeira": true }} />
                </FormField>
                <FormField label="Emissor do cartão" required error={erros.codigoBanco}>
                  <BuscaSelect value={codigoBanco} onChange={setCodigoBanco} options={opcoesBanco} placeholder="Selecionar emissor" rotulo="Emissor do cartão" atributos={{ "data-campo-banco": true }} />
                </FormField>
              </div>
              <div className="grid gap-4 sm:grid-cols-4">
                <FormField label="Conta padrão para pagamento" required error={erros.contaPagamentoId}>
                  <BuscaSelect value={contaPagamentoId} onChange={setContaPagamentoId} options={opcoesPagamento} placeholder="Pesquisar conta pela descrição ou banco"
                    rotulo="Conta padrão para pagamento" atributos={{ "data-campo-conta-pagamento": true }} />
                </FormField>
                <FormField label="Dia do fechamento" required error={erros.diaFechamento}>
                  <Input value={diaFechamento} onChange={(e) => setDiaFechamento(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" data-campo="diaFechamento" />
                </FormField>
                <FormField label="Dia do vencimento" required error={erros.diaVencimento}>
                  <Input value={diaVencimento} onChange={(e) => setDiaVencimento(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" data-campo="diaVencimento" />
                </FormField>
              </div>
            </div>
          )}
          {tipo && !["CORRENTE", "CAIXINHA", "CARTAO_CREDITO"].includes(tipo) && (
            <div className="grid gap-4 sm:grid-cols-3" data-dados-tipo={tipo}>
              <FormField label="Nome da conta" required error={erros.nome} hint="Dê um nome para identificar esta conta depois">
                <Input value={nome} onChange={(e) => setNome(e.target.value)} data-campo="nome" />
              </FormField>
              <FormField label="Banco" error={erros.codigoBanco}>
                <BuscaSelect value={codigoBanco} onChange={setCodigoBanco} options={opcoesBanco} placeholder="Selecionar banco" rotulo="Banco" atributos={{ "data-campo-banco": true }} />
              </FormField>
            </div>
          )}
          <Continuar onClick={continuar2} />
        </PassoCartao>

        <PassoCartao n={3} titulo={escolheForma ? "Defina a forma de cadastro" : "Informe o saldo"} aberto={aberto1 === 3 && feitos.has(2)} feito={feitos.has(3) && saldoOk} resumo={resumo3} onEditar={() => feitos.has(2) && editarPasso(3)} bloqueado={!feitos.has(2)}>
          {escolheForma && (
            <div role="radiogroup" aria-label="Forma de cadastro" className="grid gap-3 sm:grid-cols-2" data-forma-cadastro>
              {([["IMPORTAR", "Importar extrato", "Leia o arquivo .OFX do banco: o Frivo sugere o saldo e abre a conciliação."], ["SEM_EXTRATO", "Cadastrar sem extrato", "Informe a data e o saldo. O extrato pode entrar depois."]] as const).map(([v, titulo, frase]) => (
                <label key={v} data-forma={v} className={cn("flex items-start gap-2 rounded-lg border px-3 py-3 cursor-pointer transition-colors",
                  forma === v ? "border-primary-500 bg-primary-50 ring-1 ring-primary-500" : "border-surface-border hover:bg-surface-alt")}>
                  <input type="radio" name="forma-cadastro" value={v} checked={forma === v} onChange={() => setForma(v)} className="accent-primary-600 mt-1" />
                  <span><span className="block text-base font-medium text-ink">{titulo}</span><span className="block text-xs text-ink-muted">{frase}</span></span>
                </label>
              ))}
            </div>
          )}
          {escolheForma && forma === "IMPORTAR" && (
            <div className="flex flex-wrap items-center gap-3" data-extrato-inicial>
              <Button type="button" variant="secondary" onClick={() => inputOfx.current?.click()}><FileUp className="w-4 h-4" /> {extrato ? "Trocar arquivo" : "Escolher arquivo OFX"}</Button>
              <input ref={inputOfx} type="file" accept=".ofx,.OFX,application/x-ofx" className="hidden" data-arquivo-ofx
                onChange={(e) => { void escolherExtrato(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              {extrato && <span className="text-sm text-ink" data-extrato-lido>{extrato.arquivo.name}: {extrato.linhas} {extrato.linhas === 1 ? "lançamento" : "lançamentos"}{extrato.comSaldo ? "" : ". O arquivo não traz o saldo: informe abaixo"}</span>}
            </div>
          )}
          {formaOk && <div className="grid gap-4 sm:grid-cols-3" data-passo-saldo>
            <FormField label="Início dos lançamentos no Frivo" required error={erros.saldoInicialEm} hint={`Informe uma data até ${formatarData(hoje)}`}>
              <InputData value={saldoInicialEm} onChange={(v) => { setSaldoInicialEm(v); setFeitos((f) => new Set([...f, 3])); }} aria-label="Início dos lançamentos no Frivo" />
            </FormField>
            <FormField label="Saldo final da conta no dia anterior" required error={erros.saldoInicial} hint={tipo === "CARTAO_CREDITO" ? DICA_SALDO_DO_CARTAO : undefined}>
              <InputDinheiro comSinal valor={saldoInicial} onChange={(v) => { setSaldoInicial(v); setFeitos((f) => new Set([...f, 3])); }} aria-label="Saldo final da conta no dia anterior" data-campo="saldoInicial" />
            </FormField>
          </div>}
        </PassoCartao>

        {item && (
          <div className="border border-surface-border rounded-card px-4" data-emite-boleto>
            <ToggleSwitch
              checked={!!boleto} onChange={mudarBoleto} label="Emite boleto"
              description={codigoBanco === "341" ? "O boleto sai pelo Itaú quando esta é a conta de recebimento em Integrações bancárias › Itaú." : codigoBanco !== CODIGO_INTER ? "Por ora só Banco Inter (077) e Itaú (341)." : !podeConfigurarBanco ? "Só quem configura o banco liga ou desliga." : "O boleto do banco cai nesta conta."}
              disabled={ligando || !podeConfigurarBanco || (codigoBanco !== CODIGO_INTER && !boleto) || item.ativo === false}
            />
            {boleto && (
              <div className="flex items-center gap-2 pb-3 text-sm">
                <span className="text-ink-muted">Integração:</span>
                <StatusPill tom={boleto.tom} tamanho="sm">{boleto.texto}</StatusPill>
                <Link href={hrefSecaoConfig("banco-inter")} className="text-primary-600 hover:underline">Abrir integração</Link>
              </div>
            )}
          </div>
        )}
      </div>
      <RodapeJanela>
        <Button type="button" variant="secondary" onClick={onFechar} data-cancelar-janela>Cancelar</Button>
        <Button type="button" disabled={!podeSalvar} loading={salvando} onClick={salvar} data-salvar-conta><Check className="w-4 h-4" /> Salvar</Button>
      </RodapeJanela>
    </Modal>
  );
}

/** Um passo: aberto, mostra o conteúdo; feito e fechado, mostra o que foi escolhido e "Editar" */
function PassoCartao({ n, titulo, aberto, feito, resumo, onEditar, bloqueado, children }: {
  n: Passo; titulo: string; aberto: boolean; feito: boolean; resumo: string; onEditar: () => void; bloqueado?: boolean; children: ReactNode;
}) {
  return (
    <section className={cn("border border-surface-border rounded-card bg-white", bloqueado && "opacity-70")} data-passo={n} data-passo-aberto={aberto ? "" : undefined} data-passo-feito={feito ? "" : undefined}>
      <header className="flex items-center gap-2 px-4 py-3">
        <CircleCheck className={cn("w-5 h-5 shrink-0", feito ? "text-success-600" : "text-ink-subtle")} aria-hidden />
        <h3 className="text-base font-semibold text-ink">{titulo} <span className="text-atrasado" aria-hidden>*</span></h3>
        {feito && !aberto && <button type="button" onClick={onEditar} className="text-sm font-medium text-primary-600 hover:underline" data-editar-passo={n}>Editar</button>}
        {feito && !aberto && resumo && <span className="text-sm text-ink-muted truncate min-w-0" data-resumo-passo={n}>{resumo}</span>}
        <span className="ml-auto text-ink-subtle" aria-hidden>{aberto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</span>
      </header>
      {aberto && <div className="px-4 pb-4 space-y-4 border-t border-surface-border pt-4">{children}</div>}
    </section>
  );
}

function OpcaoTipo({ tipo, marcado, onEscolher, grande }: { tipo: TipoConta; marcado: boolean; onEscolher: (t: TipoConta) => void; grande?: boolean }) {
  const Icone = ICONE[tipo];
  return (
    <label className={cn(
      "flex flex-col rounded-lg border cursor-pointer transition-colors",
      marcado ? "border-primary-500 bg-primary-50 ring-1 ring-primary-500" : "border-surface-border hover:bg-surface-alt",
    )} data-tipo-conta={tipo}>
      {/* O nome e o ícone em cima, a frase embaixo da linha, como no Conta Azul */}
      <span className={cn("flex items-center gap-2 px-4 border-b", grande ? "py-3.5" : "py-2.5 sm:py-3.5", marcado ? "border-primary-200" : "border-surface-border")}>
        <input type="radio" name="tipo-conta" value={tipo} checked={marcado} onChange={() => onEscolher(tipo)} className="accent-primary-600 shrink-0" />
        <span className="flex-1 min-w-0 text-base font-medium text-ink">{ROTULO_TIPO[tipo]}</span>
        <Icone className="w-5 h-5 text-ink-muted shrink-0" aria-hidden />
      </span>
      <span className="block px-4 py-3 text-xs text-ink-muted" data-frase-tipo>{FRASE_TIPO[tipo]}</span>
    </label>
  );
}

function Continuar({ onClick }: { onClick: () => void }) {
  return (
    <div className="pt-2 border-t border-surface-border">
      <Button type="button" onClick={onClick} data-continuar>Continuar</Button>
    </div>
  );
}
