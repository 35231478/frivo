"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { BuscaSelect } from "@/components/ui/busca-select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Drawer } from "@/components/ui/drawer";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { BANCOS, CODIGO_INTER, bancoDoCodigo, rotuloBanco } from "@/lib/financeiro/bancos";
import {
  BANDEIRAS, errosDoSaldo, errosDosDados, MODALIDADES, OUTROS_TIPOS, podeSerPadrao, resumoDosDados, ROTULO_MODALIDADE,
  ROTULO_TIPO_CONTA, rotuloNome, TIPOS_PRINCIPAIS, ehTipoConta, type TipoConta,
} from "@/lib/financeiro/contas-financeiras";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { hojeBR } from "@/lib/periodo";

type Boleto = { tom: TomStatus; texto: string } | null;

/** "1234.5" (do banco) → "1.234,50" (no campo) */
const valorParaCampo = (v: unknown) =>
  v == null || v === "" ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const texto = (v: unknown) => (v == null ? "" : String(v));

/** O que trava "Excluir" (o servidor confere de novo): movimento ou boleto ligado */
export function motivoExcluirNaTela(item: { movimentos?: number; boleto?: unknown } | null): string | null {
  if (!item) return null;
  if (item.movimentos) return "Excluir bloqueado: há lançamentos nesta conta. Inative para tirá-la dos lançamentos novos.";
  if (item.boleto) return "Excluir bloqueado: o boleto cai nesta conta. Desligue “Emite boleto” antes.";
  return null;
}

export type PassoConta = 1 | 2 | 3;
type Passo = PassoConta;

/** Um passo do cadastro: aberto mostra o corpo; feito e fechado mostra o que foi escolhido e "Editar" */
function PassoCadastro({ n, titulo, aberto, feito, resumo, onEditar, children }: {
  n: Passo; titulo: string; aberto: boolean; feito: boolean; resumo: ReactNode; onEditar: () => void; children: ReactNode;
}) {
  return (
    <section className="border border-surface-border rounded-lg" data-passo={n} data-passo-aberto={aberto ? "" : undefined}>
      <header className="flex items-center gap-3 px-3 py-2.5">
        <span className={cn("w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center shrink-0",
          feito && !aberto ? "bg-ok-claro text-ok-texto" : "bg-primary-50 text-primary-700")}>
          {feito && !aberto ? <Check className="w-3.5 h-3.5" /> : n}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">{titulo}</p>
          {!aberto && feito && <p className="text-xs text-ink-muted truncate" data-resumo-passo>{resumo}</p>}
        </div>
        {!aberto && feito && (
          <button type="button" onClick={onEditar} className="inline-flex items-center gap-1 text-sm text-primary-600 hover:underline" data-editar-passo={n}>
            <Pencil className="w-3.5 h-3.5" /> Editar
          </button>
        )}
      </header>
      {aberto && <div className="px-3 pb-3 space-y-4 border-t border-surface-border pt-3">{children}</div>}
    </section>
  );
}

/**
 * Gaveta da conta financeira (CadastroPadrao › contas-bancarias), em três passos como no Conta Azul: o tipo, os dados
 * conforme o tipo e o saldo. Salvar só acende no fim. Na conta já criada: "Emite boleto" (Banco Inter) e Excluir (só sem
 * movimento; com movimento, inativar no menu da linha).
 */
export function EditorContaBancaria({ item, aberto, onFechar, onSalvo, aoMudarFora, passoInicial }: EditorCadastroProps & {
  aoMudarFora: () => void;
  /** Abrir já num passo (o detalhe da conta: "Editar saldo inicial da conta" abre no 3) */
  passoInicial?: PassoConta;
}) {
  const { pode } = usePermissoes();
  const podeConfigurarBanco = pode("configuracoes", "gerenciar");
  const hoje = hojeBR();
  const [passo, setPasso] = useState<Passo | null>(1);
  const [feitos, setFeitos] = useState<Set<Passo>>(new Set());
  const [tipo, setTipo] = useState<TipoConta | "">("");
  const [outros, setOutros] = useState(false);
  const [f, setF] = useState<Record<string, string>>({});
  const [padrao, setPadrao] = useState(false);
  const [boleto, setBoleto] = useState<Boleto>(null);
  const [contas, setContas] = useState<{ id: string; nome: string }[]>([]);
  const [erro, setErro] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [ligando, setLigando] = useState(false);
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setErro(""); setErros({}); setConfirmarExcluir(false);
    const t = ehTipoConta(item?.tipo) ? item.tipo : "";
    setTipo(t); setOutros(!!t && (OUTROS_TIPOS as readonly string[]).includes(t));
    setF({
      nome: texto(item?.nome), codigoBanco: texto(item?.codigoBanco), agencia: texto(item?.agencia), conta: texto(item?.conta),
      modalidade: texto(item?.modalidade), cartaoFinal: texto(item?.cartaoFinal), cartaoBandeira: texto(item?.cartaoBandeira),
      cartaoEmissor: texto(item?.cartaoEmissor), cartaoContaPagamentoId: texto(item?.cartaoContaPagamentoId),
      cartaoDiaFechamento: texto(item?.cartaoDiaFechamento), cartaoDiaVencimento: texto(item?.cartaoDiaVencimento),
      saldoInicial: valorParaCampo(item?.saldoInicial), saldoInicialEm: typeof item?.saldoInicialEm === "string" ? item.saldoInicialEm.slice(0, 10) : "",
    });
    setPadrao(item?.padrao === true); setBoleto((item?.boleto as Boleto) ?? null);
    // A conta antiga sem tipo abre no passo 1; com tipo, os três passos fechados, com o resumo
    if (item && t) { setFeitos(new Set([1, 2, 3])); setPasso(passoInicial ?? null); } else { setFeitos(new Set()); setPasso(1); }
  }, [aberto, item, passoInicial]);

  // As contas da empresa (a conta padrão para pagamento do cartão), só quando o cartão aparece
  useEffect(() => {
    if (!aberto || tipo !== "CARTAO_CREDITO" || contas.length) return;
    void fetch("/api/cadastros/contas-bancarias?ativo=sim&por=200", { cache: "no-store" }).then((r) => r.json()).then((d) => {
      if (Array.isArray(d?.itens)) setContas(d.itens.filter((c: { id: string; tipo?: string }) => c.id !== item?.id && c.tipo !== "CARTAO_CREDITO"));
    }).catch(() => {});
  }, [aberto, tipo, contas.length, item?.id]);

  const opcoesBanco = useMemo(() => BANCOS.map((b) => ({ value: b.codigo, label: rotuloBanco(b) })), []);
  const nomeBanco = (c: string | null | undefined) => bancoDoCodigo(c ?? null)?.nome ?? "";
  const bancoAntigo = !f.codigoBanco && typeof item?.banco === "string" && item.banco.trim() ? item.banco.trim() : null;
  const ehInter = f.codigoBanco === CODIGO_INTER;
  const motivoExcluir = motivoExcluirNaTela(item ? { movimentos: item.movimentos as number, boleto } : null);
  const mudar = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const dados = { ...f, tipo: tipo || null };

  const concluir = (n: Passo, e: Record<string, string>) => {
    setErros(e);
    if (Object.keys(e).length) return;
    const novos = new Set(feitos).add(n);
    setFeitos(novos);
    // O próximo passo que falta; com todos feitos, fecha
    setPasso(([1, 2, 3] as Passo[]).find((p) => !novos.has(p)) ?? null);
  };
  const escolherTipo = (t: TipoConta) => {
    setTipo(t); setErros({});
    const novos = new Set(feitos).add(1);
    novos.delete(2);
    setFeitos(novos);
    setPasso(2);
  };
  const tudoFeito = feitos.has(1) && feitos.has(2) && feitos.has(3) && passo === null;

  async function salvar() {
    const e = { ...errosDosDados(dados), ...errosDoSaldo(f, hoje) };
    if (Object.keys(e).length) { setErros(e); setPasso(e.tipo ? 1 : e.saldoInicial || e.saldoInicialEm ? 3 : 2); return; }
    setSalvando(true); setErro(""); setErros({});
    const r = await salvarCadastro("contas-bancarias", item?.id ?? null, {
      tipo, nome: f.nome.trim(), codigoBanco: f.codigoBanco || null, agencia: f.agencia.trim() || null, conta: f.conta.trim() || null,
      modalidade: f.modalidade || null, cartaoFinal: f.cartaoFinal.trim() || null, cartaoBandeira: f.cartaoBandeira || null,
      cartaoEmissor: f.cartaoEmissor.trim() || null, cartaoContaPagamentoId: f.cartaoContaPagamentoId || null,
      cartaoDiaFechamento: f.cartaoDiaFechamento ? Number(f.cartaoDiaFechamento) : null, cartaoDiaVencimento: f.cartaoDiaVencimento ? Number(f.cartaoDiaVencimento) : null,
      saldoInicial: f.saldoInicial.trim(), saldoInicialEm: f.saldoInicialEm, padrao: podeSerPadrao(tipo || null) && padrao,
    });
    setSalvando(false);
    if (!r.ok) { setErro(r.erro); setErros(r.campos ?? {}); return; }
    onSalvo(r.item);
  }

  async function mudarBoleto(emite: boolean) {
    if (!item) return;
    setLigando(true); setErro("");
    try {
      const res = await fetch(`/api/contas-bancarias/${item.id}/boleto`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emite }) });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível mudar o boleto."); return; }
      setBoleto(d.boleto ?? null);
      aoMudarFora();
    } catch { setErro("Erro de conexão: nada mudou."); } finally { setLigando(false); }
  }

  async function excluir() {
    if (!item) return;
    setSalvando(true); setErro("");
    try {
      const res = await fetch(`/api/contas-bancarias/${item.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setErro(d?.erro ?? "Não foi possível excluir."); setConfirmarExcluir(false); return; }
      toast("Conta financeira excluída.");
      onFechar(); aoMudarFora();
    } catch { setErro("Erro de conexão: nada foi excluído."); } finally { setSalvando(false); }
  }

  const BotaoTipo = ({ t }: { t: TipoConta }) => (
    <button type="button" onClick={() => escolherTipo(t)} data-tipo-conta={t}
      className={cn("px-3 py-2 rounded-lg border text-sm text-left transition-colors",
        tipo === t ? "border-primary-500 bg-primary-50 text-primary-700 font-medium" : "border-surface-border text-ink hover:bg-surface-alt")}>
      {ROTULO_TIPO_CONTA[t]}
    </button>
  );
  const Continuar = ({ onClick }: { onClick: () => void }) => (
    <div className="flex justify-end"><Button type="button" variant="secondary" onClick={onClick} data-continuar>Continuar</Button></div>
  );

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar}
      titulo={item ? `Editar ${item.nome}` : "Nova conta financeira"}
      rodape={<>
        {item && (
          <span className="mr-auto" data-excluir-conta>
            {confirmarExcluir
              ? <Button type="button" variant="danger" loading={salvando} onClick={excluir}><Trash2 className="w-4 h-4" /> Confirmar exclusão</Button>
              : <Button type="button" variant="ghost" disabled={!!motivoExcluir} title={motivoExcluir ?? undefined} onClick={() => setConfirmarExcluir(true)}><Trash2 className="w-4 h-4" /> Excluir</Button>}
          </span>
        )}
        <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button type="button" loading={salvando && !confirmarExcluir} disabled={!tudoFeito} onClick={salvar} data-salvar-conta><Check className="w-4 h-4" /> Salvar</Button>
      </>}
    >
      <div className="space-y-3">
        {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>}
        {item && item.ativo === false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2">Conta inativa: não aparece nos lançamentos novos até ser reativada.</p>}

        <PassoCadastro n={1} titulo="Escolha o tipo de conta" aberto={passo === 1} feito={feitos.has(1)} resumo={tipo ? ROTULO_TIPO_CONTA[tipo] : ""} onEditar={() => setPasso(1)}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">{TIPOS_PRINCIPAIS.map((t) => <BotaoTipo key={t} t={t} />)}</div>
          <button type="button" onClick={() => setOutros((v) => !v)} className="text-sm text-primary-600 hover:underline" data-outras-opcoes>Outras opções</button>
          {outros && <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">{OUTROS_TIPOS.map((t) => <BotaoTipo key={t} t={t} />)}</div>}
          {erros.tipo && <p className="text-xs text-atrasado-texto">{erros.tipo}</p>}
        </PassoCadastro>

        <PassoCadastro n={2} titulo="Preencha os dados" aberto={passo === 2 && !!tipo} feito={feitos.has(2)} resumo={resumoDosDados(dados, nomeBanco)} onEditar={() => setPasso(2)}>
          {tipo === "CORRENTE" && (
            <FormField label="Banco" required error={erros.codigoBanco} hint={bancoAntigo ? `No cadastro antigo: “${bancoAntigo}”. Escolha na lista.` : undefined}>
              <BuscaSelect value={f.codigoBanco} onChange={mudar("codigoBanco")} options={opcoesBanco} placeholder="Escolha o banco" rotulo="Banco" atributos={{ "data-campo-banco": true }} />
            </FormField>
          )}
          {tipo === "CORRENTE" && (
            <FormGrid cols={2}>
              <FormField label="Agência (sem dígito)" required error={erros.agencia}>
                <Input value={f.agencia} onChange={(e) => mudar("agencia")(e.target.value)} inputMode="numeric" data-campo="agencia" />
              </FormField>
              <FormField label="Conta (com dígito)" required error={erros.conta}>
                <Input value={f.conta} onChange={(e) => mudar("conta")(e.target.value)} placeholder="Ex.: 12345-6" data-campo="conta" />
              </FormField>
            </FormGrid>
          )}
          <FormField label={rotuloNome(tipo || null)} required error={erros.nome}>
            <Input value={f.nome} onChange={(e) => mudar("nome")(e.target.value)} data-campo="nome" />
          </FormField>
          {tipo === "CORRENTE" && (
            <FormField label="Modalidade da conta" required error={erros.modalidade}>
              <select value={f.modalidade} onChange={(e) => mudar("modalidade")(e.target.value)} className="input" data-campo="modalidade" aria-label="Modalidade da conta">
                <option value="">Escolha</option>
                {MODALIDADES.map((m) => <option key={m} value={m}>{ROTULO_MODALIDADE[m]}</option>)}
              </select>
            </FormField>
          )}
          {tipo === "CARTAO_CREDITO" && (
            <>
              <FormGrid cols={2}>
                <FormField label="Últimos 4 números do cartão" required error={erros.cartaoFinal}>
                  <Input value={f.cartaoFinal} onChange={(e) => mudar("cartaoFinal")(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" data-campo="cartaoFinal" />
                </FormField>
                <FormField label="Bandeira do cartão" required error={erros.cartaoBandeira}>
                  <select value={f.cartaoBandeira} onChange={(e) => mudar("cartaoBandeira")(e.target.value)} className="input" data-campo="cartaoBandeira" aria-label="Bandeira do cartão">
                    <option value="">Escolha</option>
                    {BANDEIRAS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </FormField>
              </FormGrid>
              <FormField label="Emissor do cartão" required error={erros.cartaoEmissor}>
                <Input value={f.cartaoEmissor} onChange={(e) => mudar("cartaoEmissor")(e.target.value)} placeholder="Ex.: Banco Inter" data-campo="cartaoEmissor" />
              </FormField>
              <FormField label="Conta padrão para pagamento" required error={erros.cartaoContaPagamentoId}>
                <BuscaSelect value={f.cartaoContaPagamentoId} onChange={mudar("cartaoContaPagamentoId")} options={contas.map((c) => ({ value: c.id, label: c.nome }))}
                  placeholder="Escolha a conta" rotulo="Conta padrão para pagamento" atributos={{ "data-campo-conta-pagamento": true }} />
              </FormField>
              <FormGrid cols={2}>
                <FormField label="Dia do fechamento" required error={erros.cartaoDiaFechamento}>
                  <Input value={f.cartaoDiaFechamento} onChange={(e) => mudar("cartaoDiaFechamento")(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" data-campo="cartaoDiaFechamento" />
                </FormField>
                <FormField label="Dia do vencimento" required error={erros.cartaoDiaVencimento}>
                  <Input value={f.cartaoDiaVencimento} onChange={(e) => mudar("cartaoDiaVencimento")(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" data-campo="cartaoDiaVencimento" />
                </FormField>
              </FormGrid>
            </>
          )}
          {tipo && (OUTROS_TIPOS as readonly string[]).includes(tipo) && (
            <FormField label="Banco" error={erros.codigoBanco}>
              <BuscaSelect value={f.codigoBanco} onChange={mudar("codigoBanco")} options={opcoesBanco} placeholder="Escolha o banco" rotulo="Banco" atributos={{ "data-campo-banco": true }} />
            </FormField>
          )}
          {podeSerPadrao(tipo || null) && (
            <ToggleSwitch checked={padrao} onChange={setPadrao} label="Use esta conta como padrão ao criar receitas e despesas" disabled={item?.ativo === false} />
          )}
          <Continuar onClick={() => concluir(2, errosDosDados(dados))} />
        </PassoCadastro>

        <PassoCadastro n={3} titulo="Informe o saldo" aberto={passo === 3} feito={feitos.has(3)}
          resumo={f.saldoInicialEm ? `${formatarData(f.saldoInicialEm)} · ${f.saldoInicial ? `R$ ${f.saldoInicial}` : ""}` : ""} onEditar={() => setPasso(3)}>
          <FormGrid cols={2}>
            <FormField label="Início dos lançamentos no Frivo" required error={erros.saldoInicialEm}>
              <InputData value={f.saldoInicialEm} onChange={mudar("saldoInicialEm")} aria-label="Início dos lançamentos no Frivo" max={hoje} />
            </FormField>
            <FormField label="Saldo final da conta no dia anterior" required error={erros.saldoInicial}>
              <Input value={f.saldoInicial} onChange={(e) => mudar("saldoInicial")(e.target.value)} inputMode="decimal" placeholder="0,00" data-campo="saldoInicial" />
            </FormField>
          </FormGrid>
          <Continuar onClick={() => concluir(3, errosDoSaldo(f, hoje))} />
        </PassoCadastro>

        {item && typeof item.saldo === "number" && (
          <p className="text-sm text-ink-muted" data-saldo-hoje>
            Saldo atual no Frivo <span className="font-semibold text-ink tabular-nums">{formatarMoeda(item.saldo)}</span>
          </p>
        )}

        {item && (
          <div className="border border-surface-border rounded-lg px-3" data-emite-boleto>
            <ToggleSwitch
              checked={!!boleto} onChange={mudarBoleto} label="Emite boleto"
              description={!ehInter ? "Por ora só Banco Inter (077)." : !podeConfigurarBanco ? "Só quem configura o banco liga ou desliga." : "O boleto do banco cai nesta conta."}
              disabled={ligando || !podeConfigurarBanco || (!ehInter && !boleto) || item.ativo === false}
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
        {motivoExcluir && <p className="text-xs text-ink-muted" data-motivo-excluir>{motivoExcluir}</p>}
      </div>
    </Drawer>
  );
}
