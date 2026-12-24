"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { confirmar, toast } from "@/components/ui/avisos";
import { OrcamentoForm } from "@/components/forms/orcamento-form";
import { NotasDaOsParaOrcamento } from "@/components/os/os-notas-para-orcamento";
import type { DadosNovoOrcamento } from "@/lib/orcamentos/form-dados";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * "Criar orçamento" SEM sair da OS: abre o construtor de verdade do módulo comercial
 * (OrcamentoForm, a mesma tela de /orcamentos/novo e a mesma API) numa gaveta, já com o cliente
 * da OS e a OS vinculada. Ao salvar, o orçamento aparece na aba Comercial e a gaveta fecha.
 * Quem não pode criar orçamento não vê o botão (o servidor também recusa: orcamentos.criar).
 *
 * R5 (`origem`): o orçamento NASCE da OS (o cartão "Orçamento a fazer"): cliente, unidade e equipamentos da OS já
 * preenchidos, a OS fica como a de origem e, ao lado, o que o técnico escreveu e as fotos.
 */
export function OsNovoOrcamento({ osId, numeroOs, onCriado, origem = false, rotuloField = false }: {
  osId: string; numeroOs: string; onCriado: (orcamento: any) => void;
  origem?: boolean;
  /** a aba Orçamentos igual ao Field: o botão diz "Adicionar orçamento", com o + depois */
  rotuloField?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState<DadosNovoOrcamento | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (!aberto) return;
    setDados(null); setErro("");
    let vivo = true;
    fetch(`/api/orcamentos/form-dados?${origem ? "origemOsId" : "osId"}=${encodeURIComponent(osId)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (r.ok) setDados(d); else setErro(d.erro ?? "Não foi possível abrir o orçamento. Tente de novo.");
      })
      .catch(() => vivo && setErro("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [aberto, osId, origem, tentativa]);

  async function fechar() {
    // Gaveta com o construtor aberto: fechar sem querer perderia o que foi montado
    if (dados && !(await confirmar({ mensagem: "Fechar sem criar o orçamento? O que foi preenchido será perdido.", confirmarTexto: "Fechar", perigo: true }))) return;
    setAberto(false);
  }

  const form = dados && (
    <OrcamentoForm
      mode="novo" {...dados}
      embutido={{
        osId,
        onCancelar: fechar,
        onSalvo: (orc) => {
          setAberto(false);
          toast(origem ? `Orçamento ${orc.codigo} criado a partir desta OS.` : `Orçamento ${orc.codigo} criado e vinculado a esta OS.`);
          onCriado(orc);
        },
      }}
    />
  );

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} data-criar-orcamento={origem ? "origem" : ""}
        className="inline-flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shadow-sm">
        {rotuloField ? <>Adicionar orçamento <Plus className="w-4 h-4" /></> : <><Plus className="w-4 h-4" /> Criar orçamento</>}
      </button>
      <Drawer aberto={aberto} onFechar={fechar} titulo={origem ? `Novo orçamento da ${rotuloDaOs(numeroOs)}` : `Novo orçamento — ${numeroOs}`}
        largura={origem ? "w-full sm:w-[94vw] sm:max-w-[1480px]" : "w-full sm:w-[88vw] sm:max-w-[1180px]"}>
        <div data-gaveta-orcamento={origem ? "origem" : ""}>
          {erro && <ErroAoCarregar oque="os dados do orçamento" motivo={erro} onTentar={() => setTentativa((n) => n + 1)} />}
          {!erro && !dados && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Abrindo o construtor de orçamento…</p>}
          {dados && (origem ? (
            // Ao lado no computador; no celular, as notas vêm primeiro (o que ler antes de montar os itens)
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
              <div className="min-w-0 order-2 xl:order-1">{form}</div>
              <div className="order-1 xl:order-2 xl:sticky xl:top-0 xl:max-h-[calc(100dvh-8rem)] xl:overflow-y-auto">
                <NotasDaOsParaOrcamento osId={osId} numeroOs={numeroOs} />
              </div>
            </div>
          ) : form)}
        </div>
      </Drawer>
    </>
  );
}
