"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { toast } from "@/components/ui/avisos";
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { formatarMoeda } from "@/lib/utils";
import { numeroDigitado, type ErrosDeCampo } from "@/lib/forms/erros";
import { AnexosDaConta, EscolherAnexos, ListaAnexos, conferirArquivos, enviarAnexos } from "@/components/financeiro/lancamento/bloco-anexos";
import { ROTA_TRANSFERENCIA, avisoAnexosNaoEnviados } from "@/lib/financeiro/anexos-receber";
import { descricaoDaTransferencia, MSG_DATA, MSG_DATA_FUTURA, MSG_DESCRICAO, MSG_DESTINO, MSG_MESMA_CONTA, MSG_ORIGEM, MSG_VALOR } from "@/lib/financeiro/transferencias";

/** Uma conta da empresa para a transferência: o nome, se está ativa e o saldo de hoje (Parte 1) */
export interface ContaTransferencia { id: string; nome: string; ativo: boolean; saldo: number }

interface Dados { contaOrigemId: string; contaDestinoId: string; descricao: string; data: string; valor: number | null }

const valorParaTexto = (v: number | null) => (v === null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/**
 * A gaveta da transferência entre contas (docs/fluxo-extrato/proposta.md, Parte 3), a mesma para criar (Nova ▾ do
 * extrato) e editar (a linha da transferência). Os campos e a ordem do Conta Azul: conta de origem, conta de destino,
 * descrição, data da transferência, valor e anexo (o comprovante). Embaixo de cada conta, o saldo dela hoje. A descrição
 * já vem com a origem e o destino, e acompanha a escolha das contas até a pessoa escrever a dela.
 * `editarId` abre a transferência gravada; sem ele, uma nova, com a data de hoje.
 */
export function TransferenciaGaveta({ aberto, onFechar, editarId, contas, hoje, inicial }: {
  aberto: boolean;
  onFechar: () => void;
  editarId?: string | null;
  /** Todas as contas da empresa (a inativa só aparece quando já está na transferência editada) */
  contas: ContaTransferencia[];
  /** "AAAA-MM-DD" (Brasília) */
  hoje: string;
  /** Nova transferência já preenchida (D-15: o saldo da conta que vai ser inativada) */
  inicial?: Partial<Omit<Dados, "data">>;
}) {
  const router = useRouter();
  const editando = !!editarId;
  const vazio: Dados = { contaOrigemId: "", contaDestinoId: "", descricao: "", data: hoje, valor: null };
  const [f, setF] = useState<Dados>(vazio);
  const [antes, setAntes] = useState<Pick<Dados, "contaOrigemId" | "contaDestinoId"> | null>(null);
  const [valorTexto, setValorTexto] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [alterado, setAlterado] = useState(false);
  /** Os arquivos escolhidos na nova: vão depois de criar (na edição, cada um é gravado na hora) */
  const [anexos, setAnexos] = useState<File[]>([]);
  const erros = useErrosDoFormulario();

  useEffect(() => {
    if (!aberto) return;
    setF({ ...vazio, ...(!editarId && inicial) }); setValorTexto(!editarId && inicial?.valor ? valorParaTexto(inicial.valor) : ""); setAntes(null); setAlterado(false); setAnexos([]); erros.limparTudo();
    if (!editarId) return;
    setCarregando(true);
    fetch(`/api/financeiro/transferencias/${encodeURIComponent(editarId)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok || !d) { erros.definirGeral(d?.erro ?? "Não foi possível abrir a transferência. Tente de novo."); return; }
        setF({ contaOrigemId: d.contaOrigemId, contaDestinoId: d.contaDestinoId, descricao: d.descricao, data: d.data, valor: d.valor });
        setAntes({ contaOrigemId: d.contaOrigemId, contaDestinoId: d.contaDestinoId });
        setValorTexto(valorParaTexto(d.valor));
      })
      .catch(() => erros.definirGeral("Sem conexão. Tente de novo."))
      .finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, editarId]);

  const nome = (id: string) => contas.find((c) => c.id === id)?.nome;
  const mudar = <K extends keyof Dados>(k: K, v: Dados[K]) => {
    setF((a) => ({ ...a, [k]: v }));
    setAlterado(true);
  };
  function escolherAnexos(lista: File[]) {
    const { aceitos, erro } = conferirArquivos(lista);
    erros.definirCampo("anexos", erro);
    if (aceitos.length) { setAnexos((xs) => [...xs, ...aceitos]); setAlterado(true); }
  }

  /** Escolher a conta reescreve a descrição que a gaveta escreveu, na nova e na editada; a digitada fica como está */
  const mudarConta = (campo: "contaOrigemId" | "contaDestinoId", v: string) => {
    const nome = (id: string) => contas.find((c) => c.id === id)?.nome;
    setF((a) => {
      const n = { ...a, [campo]: v };
      const automatica = (!editando && !a.descricao.trim()) || a.descricao === descricaoDaTransferencia(nome(a.contaOrigemId), nome(a.contaDestinoId));
      return automatica ? { ...n, descricao: descricaoDaTransferencia(nome(n.contaOrigemId), nome(n.contaDestinoId)) } : n;
    });
    setAlterado(true);
  };

  // As ativas; a inativa só quando já está nesta transferência (editar não a troca sozinho)
  const opcoes = (campo: "contaOrigemId" | "contaDestinoId") =>
    contas.filter((c) => c.ativo || antes?.[campo] === c.id);
  const saldo = (id: string) => {
    const c = contas.find((x) => x.id === id);
    return c ? <span data-saldo-conta={c.id}>Saldo hoje: {formatarMoeda(c.saldo)}</span> : null;
  };

  async function salvar() {
    const faltando: ErrosDeCampo = {};
    if (!f.contaOrigemId) faltando.contaOrigemId = MSG_ORIGEM;
    if (!f.contaDestinoId) faltando.contaDestinoId = MSG_DESTINO;
    else if (f.contaDestinoId === f.contaOrigemId) faltando.contaDestinoId = MSG_MESMA_CONTA;
    if (!f.descricao.trim()) faltando.descricao = MSG_DESCRICAO;
    if (!f.data) faltando.data = MSG_DATA;
    else if (f.data > hoje) faltando.data = MSG_DATA_FUTURA;
    const valor = valorTexto.trim() ? numeroDigitado(valorTexto) : null;
    if (valor === null || !(valor > 0)) faltando.valor = MSG_VALOR;
    if (!erros.validar(faltando)) return;
    setSalvando(true);
    try {
      const corpo = { contaOrigemId: f.contaOrigemId, contaDestinoId: f.contaDestinoId, descricao: f.descricao.trim(), data: f.data, valor };
      const res = await enviarConferindoRepetida(editando ? `/api/financeiro/transferencias/${encodeURIComponent(editarId!)}` : "/api/financeiro/transferencias", corpo, editando ? "PUT" : "POST");
      const d = await res.json().catch(() => null);
      if (!res.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar a transferência. Tente de novo."); return; }
      // O comprovante vai para a transferência criada; o que falhar não a desfaz, e o aviso diz qual não foi
      const falhas = !editando && anexos.length ? (await enviarAnexos(d.id, anexos, ROTA_TRANSFERENCIA)).falhas : [];
      onFechar();
      const aviso = editando ? "Transferência salva." : "Transferência criada.";
      if (falhas.length) toast(avisoAnexosNaoEnviados(aviso, falhas), "erro"); else toast(aviso);
      router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <Drawer
        aberto={aberto} onFechar={onFechar} alteracoesNaoSalvas={alterado} largura="w-full sm:max-w-xl" setaVoltar
        titulo={editando ? "Editar transferência" : "Nova transferência entre contas"}
        rodape={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={salvar} loading={salvando} disabled={carregando} data-salvar-transferencia>Salvar</Button>
          </div>
        }
      >
        <form ref={erros.ref} noValidate onSubmit={(e) => { e.preventDefault(); void salvar(); }} className="space-y-4" data-gaveta-transferencia>
          {erros.temErros && <ResumoDeErros />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Conta de origem" required name="contaOrigemId">
              <div className="space-y-1">
                <Select value={f.contaOrigemId} onChange={(e) => mudarConta("contaOrigemId", e.target.value)} aria-label="Conta de origem" disabled={carregando} data-campo-origem>
                  <option value="">Escolha a conta</option>
                  {opcoes("contaOrigemId").map((c) => <option key={c.id} value={c.id}>{c.ativo ? c.nome : `${c.nome} (inativa)`}</option>)}
                </Select>
                <p className="text-xs text-ink-muted tabular-nums min-h-4">{f.contaOrigemId && saldo(f.contaOrigemId)}</p>
              </div>
            </FormField>
            <FormField label="Conta de destino" required name="contaDestinoId">
              <div className="space-y-1">
                <Select value={f.contaDestinoId} onChange={(e) => mudarConta("contaDestinoId", e.target.value)} aria-label="Conta de destino" disabled={carregando} data-campo-destino>
                  <option value="">Escolha a conta</option>
                  {opcoes("contaDestinoId").filter((c) => c.id !== f.contaOrigemId).map((c) => <option key={c.id} value={c.id}>{c.ativo ? c.nome : `${c.nome} (inativa)`}</option>)}
                </Select>
                <p className="text-xs text-ink-muted tabular-nums min-h-4">{f.contaDestinoId && saldo(f.contaDestinoId)}</p>
              </div>
            </FormField>
          </div>
          <FormField label="Descrição" required name="descricao">
            <Input value={f.descricao} onChange={(e) => mudar("descricao", e.target.value)} maxLength={200} caixa="livre" disabled={carregando} data-campo-descricao />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Data da transferência" required name="data" formato="data">
              <InputData value={f.data} onChange={(v) => mudar("data", v)} aria-label="Data da transferência" disabled={carregando} />
            </FormField>
            <FormField label="Valor (R$)" required name="valor" formato="valor">
              <Input inputMode="decimal" value={valorTexto} onChange={(e) => { setValorTexto(e.target.value.replace(/[^\d.,]/g, "")); setAlterado(true); }}
                placeholder="0,00" disabled={carregando} data-campo-valor />
            </FormField>
          </div>
          <section className="space-y-3" data-anexos-transferencia>
            <p className="text-sm font-medium text-ink">Anexo</p>
            {editando ? <AnexosDaConta contaId={editarId!} rota={ROTA_TRANSFERENCIA} /> : (
              <>
                <FormField label="Anexo" name="anexos" rotuloOculto><EscolherAnexos onEscolher={escolherAnexos} ocupado={salvando} /></FormField>
                <ListaAnexos itens={anexos.map((a, i) => ({ chave: String(i), nome: a.name, tamanho: a.size, tipo: a.type }))}
                  onRemover={salvando ? undefined : (chave) => setAnexos((xs) => xs.filter((_, i) => String(i) !== chave))} />
              </>
            )}
          </section>
        </form>
      </Drawer>
    </ErrosDoFormulario>
  );
}
