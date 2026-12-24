"use client";

/**
 * Parte 18c: as DESPESAS do orçamento na aba Itens, como no Field (deslocamento, estadia, alimentação, pedágio...).
 * "Adicionar despesa" abre a janela com descrição, quantidade, valor unitário e observação; o lápis de cada despesa
 * edita (ou remove) só ela. Só no rascunho, com Orçamentos › Editar; o servidor confere de novo e refaz o total.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { confirmar, toast } from "@/components/ui/avisos";
import { EditarNoContexto, type EdicaoDoSelecionado } from "@/components/ui/select-cadastro-rapido";
import { numeroDoCampo, numeroParaCampo } from "@/lib/edicao-contexto";
import { formatarMoeda } from "@/lib/utils";
import { quantidadeDaLinha, totalDoUnitario } from "@/lib/orcamentos/calculo";

export interface DespesaParaEditar { id: string; descricao: string; quantidade: number; valorUnitario: number; observacao: string | null }

const enviar = async (url: string, method: string, corpo?: unknown) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }) });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.erro ?? "Não foi possível salvar a despesa. Tente de novo.");
  return d;
};

export function AdicionarDespesaOrcamento({ orcamentoId }: { orcamentoId: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [descricao, setDescricao] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [valor, setValor] = useState<number | null>(null);
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const qtd = numeroDoCampo(quantidade);
  const total = qtd && valor != null ? totalDoUnitario(quantidadeDaLinha(qtd), valor) : 0;
  const fechar = () => { setAberto(false); setErro(null); };
  const limpar = () => { setDescricao(""); setQuantidade("1"); setValor(null); setObservacao(""); };

  async function salvar() {
    if (!descricao.trim()) { setErro("Informe a descrição da despesa."); return; }
    if (!(qtd && qtd > 0)) { setErro("A quantidade precisa ser maior que zero."); return; }
    if (valor == null || valor < 0) { setErro("Informe o valor."); return; }
    setSalvando(true); setErro(null);
    try {
      await enviar(`/api/orcamentos/${orcamentoId}/despesas`, "POST", { descricao: descricao.trim(), quantidade: qtd, valorUnitario: valor, observacao: observacao.trim() || null });
      toast("Despesa incluída.");
      limpar(); fechar();
      router.refresh();
    } catch (e) { setErro((e as Error).message); } finally { setSalvando(false); }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setAberto(true)} data-adicionar-despesa>
        <Plus className="w-4 h-4" aria-hidden /> Adicionar despesa
      </Button>
      <Modal aberto={aberto} onFechar={fechar} titulo="Adicionar despesa" tamanho="md">
        <div className="space-y-3" data-form-despesa-orcamento>
          <FormField label="Descrição" required hint="Ex.: deslocamento, estadia, alimentação, pedágio.">
            <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={500} autoFocus data-campo-despesa="descricao" />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Quantidade" required>
              <Input value={quantidade} onChange={(e) => setQuantidade(e.target.value)} inputMode="decimal" data-campo-despesa="quantidade" />
            </FormField>
            <FormField label="Valor unitário" required>
              <InputDinheiro valor={valor} onChange={setValor} aria-label="Valor unitário" data-campo-despesa="valor" />
            </FormField>
          </div>
          <FormField label="Observação" hint="Aparece abaixo da despesa no documento.">
            <Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} maxLength={2000} data-campo-despesa="observacao" />
          </FormField>
          <p className="text-sm text-ink-muted">Total da despesa: <strong className="text-ink tabular-nums" data-total-despesa-nova>{formatarMoeda(total)}</strong></p>
          {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={fechar} disabled={salvando}>Cancelar</Button>
            <Button onClick={salvar} loading={salvando} data-salvar-despesa>Incluir despesa</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** O lápis da despesa: edita descrição, quantidade, valor e observação; "Remover despesa" pergunta antes. */
export function EditarDespesaOrcamento({ orcamentoId, despesa, travado }: { orcamentoId: string; despesa: DespesaParaEditar; travado: string | null }) {
  const router = useRouter();
  const url = `/api/orcamentos/${orcamentoId}/despesas/${despesa.id}`;
  const edicao: EdicaoDoSelecionado = {
    escopo: "uso", alvo: "esta despesa do orçamento", travado,
    permissao: { modulo: "orcamentos", acao: "editar" }, mensagemSucesso: "Despesa atualizada.",
    campos: [
      { nome: "descricao", label: "Descrição", obrigatorio: true },
      { nome: "quantidade", label: "Quantidade", obrigatorio: true, colunas: 3, inputMode: "decimal" },
      { nome: "valorUnitario", label: "Valor unitário (R$)", obrigatorio: true, colunas: 3, inputMode: "decimal" },
      { nome: "observacao", label: "Observação", tipo: "textarea", placeholder: "Aparece abaixo da despesa no documento" },
    ],
    valores: () => ({
      descricao: despesa.descricao, quantidade: numeroParaCampo(despesa.quantidade), valorUnitario: numeroParaCampo(despesa.valorUnitario, 2), observacao: despesa.observacao ?? "",
    }),
    linkCadastroCompleto: undefined,
    acaoSecundaria: () => ({
      rotulo: "Remover despesa",
      onClick: async () => {
        if (!(await confirmar({ titulo: `Remover "${despesa.descricao}"?`, mensagem: "A despesa sai do orçamento e do total. Para voltar, lance de novo.", confirmarTexto: "Remover", perigo: true }))) return;
        try { await enviar(url, "DELETE"); toast("Despesa removida."); router.refresh(); } catch (e) { toast((e as Error).message, "erro"); }
      },
    }),
    async salvar(_id, valores, alterados) {
      const corpo: Record<string, unknown> = {};
      for (const k of alterados) corpo[k] = k === "descricao" ? valores[k] : k === "observacao" ? valores[k] || null : numeroDoCampo(valores[k]);
      if ("quantidade" in corpo && !(Number(corpo.quantidade) > 0)) throw new Error("A quantidade precisa ser maior que zero.");
      if ("valorUnitario" in corpo && corpo.valorUnitario === null) throw new Error("Valor unitário inválido. Confira o campo.");
      await enviar(url, "PATCH", corpo);
      router.refresh();
    },
  };
  return <EditarNoContexto id={despesa.id} rotulo={`Editar ${despesa.descricao}`} edicao={edicao} />;
}
