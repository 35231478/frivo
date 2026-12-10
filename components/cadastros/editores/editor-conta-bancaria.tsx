"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Trash2 } from "lucide-react";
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
import { BANCOS, CODIGO_INTER, rotuloBanco } from "@/lib/financeiro/bancos";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { formatarMoeda } from "@/lib/utils";

type Boleto = { tom: TomStatus; texto: string } | null;

/** "1234.5" (do banco) → "1.234,50" (no campo) */
const valorParaCampo = (v: unknown) =>
  v == null || v === "" ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** O que trava "Excluir" (o servidor confere de novo): movimento ou boleto ligado */
export function motivoExcluirNaTela(item: { movimentos?: number; boleto?: unknown } | null): string | null {
  if (!item) return null;
  if (item.movimentos) return "Excluir bloqueado: há lançamentos nesta conta. Inative para tirá-la dos lançamentos novos.";
  if (item.boleto) return "Excluir bloqueado: o boleto cai nesta conta. Desligue “Emite boleto” antes.";
  return null;
}

/**
 * Gaveta da conta bancária (CadastroPadrao › contas-bancarias): nome, banco escolhido na lista do Banco Central,
 * agência e conta, saldo inicial numa data, conta padrão e "Emite boleto" (só Banco Inter; quem configura o banco).
 * Excluir só sem movimento; com movimento, inativar (no menu da linha).
 */
export function EditorContaBancaria({ item, aberto, onFechar, onSalvo, aoMudarFora }: EditorCadastroProps & { aoMudarFora: () => void }) {
  const { pode } = usePermissoes();
  const podeConfigurarBanco = pode("configuracoes", "gerenciar");
  const [nome, setNome] = useState("");
  const [codigoBanco, setCodigoBanco] = useState("");
  const [agencia, setAgencia] = useState("");
  const [conta, setConta] = useState("");
  const [saldoInicial, setSaldoInicial] = useState("");
  const [saldoInicialEm, setSaldoInicialEm] = useState("");
  const [padrao, setPadrao] = useState(false);
  const [boleto, setBoleto] = useState<Boleto>(null);
  const [erro, setErro] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [ligando, setLigando] = useState(false);
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setErro(""); setErros({}); setConfirmarExcluir(false);
    setNome(item?.nome ?? ""); setCodigoBanco((item?.codigoBanco as string | null) ?? "");
    setAgencia((item?.agencia as string | null) ?? ""); setConta((item?.conta as string | null) ?? "");
    setSaldoInicial(valorParaCampo(item?.saldoInicial));
    setSaldoInicialEm(typeof item?.saldoInicialEm === "string" ? item.saldoInicialEm.slice(0, 10) : "");
    setPadrao(item?.padrao === true); setBoleto((item?.boleto as Boleto) ?? null);
  }, [aberto, item]);

  const opcoes = useMemo(() => BANCOS.map((b) => ({ value: b.codigo, label: rotuloBanco(b) })), []);
  // Conta antiga sem código: o que foi digitado aparece como dica até escolher na lista
  const bancoAntigo = !codigoBanco && typeof item?.banco === "string" && item.banco.trim() ? item.banco.trim() : null;
  const ehInter = codigoBanco === CODIGO_INTER;
  const motivoExcluir = motivoExcluirNaTela(item ? { movimentos: item.movimentos as number, boleto } : null);

  async function salvar() {
    if (!nome.trim()) { setErros({ nome: "Informe o nome da conta." }); return; }
    if (saldoInicial.trim() && !saldoInicialEm) { setErros({ saldoInicialEm: "Informe a data do saldo inicial." }); return; }
    setSalvando(true); setErro(""); setErros({});
    const r = await salvarCadastro("contas-bancarias", item?.id ?? null, {
      nome: nome.trim(), codigoBanco: codigoBanco || null, agencia: agencia.trim() || null, conta: conta.trim() || null,
      saldoInicial: saldoInicial.trim() || null, saldoInicialEm: saldoInicialEm || null, padrao,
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
      toast("Conta bancária excluída.");
      onFechar(); aoMudarFora();
    } catch { setErro("Erro de conexão: nada foi excluído."); } finally { setSalvando(false); }
  }

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar}
      titulo={item ? `Editar ${item.nome}` : "Nova conta bancária"}
      rodape={<>
        {item && (
          <span className="mr-auto" data-excluir-conta>
            {confirmarExcluir
              ? <Button type="button" variant="danger" loading={salvando} onClick={excluir}><Trash2 className="w-4 h-4" /> Confirmar exclusão</Button>
              : <Button type="button" variant="ghost" disabled={!!motivoExcluir} title={motivoExcluir ?? undefined} onClick={() => setConfirmarExcluir(true)}><Trash2 className="w-4 h-4" /> Excluir</Button>}
          </span>
        )}
        <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button type="button" loading={salvando && !confirmarExcluir} onClick={salvar}><Check className="w-4 h-4" /> {item ? "Salvar" : "Criar"}</Button>
      </>}
    >
      <div className="space-y-4">
        {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>}
        {item && item.ativo === false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2">Conta inativa: não aparece nos lançamentos novos até ser reativada.</p>}
        <FormField label="Nome" required error={erros.nome}>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Inter principal" />
        </FormField>
        <FormField label="Banco" error={erros.codigoBanco} hint={bancoAntigo ? `No cadastro antigo: “${bancoAntigo}”. Escolha na lista.` : "Escolha na lista (código e nome do Banco Central)."}>
          <BuscaSelect value={codigoBanco} onChange={setCodigoBanco} options={opcoes} placeholder="Escolha o banco" rotulo="Banco" atributos={{ "data-campo-banco": true }} />
        </FormField>
        <FormGrid cols={2}>
          <FormField label="Agência" error={erros.agencia}>
            <Input value={agencia} onChange={(e) => setAgencia(e.target.value)} inputMode="numeric" />
          </FormField>
          <FormField label="Conta com dígito" error={erros.conta}>
            <Input value={conta} onChange={(e) => setConta(e.target.value)} placeholder="Ex.: 12345-6" />
          </FormField>
        </FormGrid>
        <FormGrid cols={2}>
          <FormField label="Saldo inicial" error={erros.saldoInicial}>
            <Input value={saldoInicial} onChange={(e) => setSaldoInicial(e.target.value)} inputMode="decimal" placeholder="0,00" />
          </FormField>
          <FormField label="Em" error={erros.saldoInicialEm}>
            <InputData value={saldoInicialEm} onChange={setSaldoInicialEm} aria-label="Data do saldo inicial" />
          </FormField>
        </FormGrid>
        {item && typeof item.saldo === "number" && (
          <p className="text-sm text-ink-muted" data-saldo-hoje>
            Saldo hoje: <span className="font-semibold text-ink tabular-nums">{formatarMoeda(item.saldo)}</span> (saldo inicial mais o que entrou)
          </p>
        )}

        <div className="divide-y divide-surface-border border border-surface-border rounded-lg px-3">
          <ToggleSwitch checked={padrao} onChange={setPadrao} label="Conta padrão" description="Vem marcada nas cobranças e nas despesas novas." disabled={item?.ativo === false} />
          <div data-emite-boleto>
            <ToggleSwitch
              checked={!!boleto} onChange={mudarBoleto} label="Emite boleto"
              description={!item ? "Salve a conta antes de ligar." : !ehInter ? "Por ora só Banco Inter (077)." : !podeConfigurarBanco ? "Só quem configura o banco liga ou desliga." : "O boleto do banco cai nesta conta."}
              disabled={!item || ligando || !podeConfigurarBanco || (!ehInter && !boleto) || item.ativo === false}
            />
            {boleto && (
              <div className="flex items-center gap-2 pb-3 text-sm">
                <span className="text-ink-muted">Integração:</span>
                <StatusPill tom={boleto.tom} tamanho="sm">{boleto.texto}</StatusPill>
                <Link href={hrefSecaoConfig("banco-inter")} className="text-primary-600 hover:underline">Abrir integração</Link>
              </div>
            )}
          </div>
        </div>
        {motivoExcluir && <p className="text-xs text-ink-muted" data-motivo-excluir>{motivoExcluir}</p>}
      </div>
    </Drawer>
  );
}
