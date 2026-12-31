import type { OpcaoIA } from "@/lib/ia/duvida";

/** As opções que vieram do servidor (ou da conversa guardada): só as inteiras */
export function opcoesDaResposta(v: unknown): OpcaoIA[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => (x && typeof x.rotulo === "string" && typeof x.pergunta === "string" ? [{ rotulo: x.rotulo, pergunta: x.pergunta, ...(x.campo === "cliente" && { campo: "cliente" as const }) }] : [])).slice(0, 6);
}

/** Os botões abaixo de uma resposta que é pergunta: o toque envia a opção como a próxima mensagem */
export function OpcoesRespostaIA({ opcoes, aoEscolher }: { opcoes: OpcaoIA[]; aoEscolher: (pergunta: string) => void }) {
  if (!opcoes.length) return null;
  // Entre clientes parecidos nada foi escolhido ainda: o rótulo diz isso, e a OS só abre depois da escolha
  const rotulo = opcoes.every((o) => o.campo === "cliente") ? "Cliente: escolha entre os parecidos" : undefined;
  return (
    <div className="mt-2.5" role={rotulo && "group"} aria-label={rotulo}>
      {rotulo && <p className="mb-1.5 text-sm font-medium text-ink" data-rotulo-opcoes>{rotulo}</p>}
      <div className="flex flex-wrap gap-2" data-opcoes-ia>
        {opcoes.map((o) => (
          <button key={o.rotulo} type="button" onClick={() => aoEscolher(o.pergunta)}
            className="min-h-[40px] rounded-card border border-surface-border bg-white px-3 py-2 text-left text-sm text-primary-600 hover:border-primary-300 hover:bg-primary-50">
            {o.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}
