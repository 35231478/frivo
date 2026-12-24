"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/avisos";
import { confirmarFecharSemSalvar } from "@/components/ui/proteger-saida";
import { useModulos } from "@/components/providers/modulos-provider";

/** Os arquivos que a leitura aceita (a câmera, a galeria ou um PDF) */
export const ACEITA_CONTA_POR_FOTO = "image/*,application/pdf";

/**
 * Conta por foto: lê o arquivo escolhido e abre a Nova despesa já preenchida. A mesma regra no Novo do menu e no ⊕ do
 * topo. `podePagar` diz se o perfil cria conta a pagar; sem o módulo de leitura, `disponivel` é falso.
 */
export function useContaPorFoto(podePagar: boolean, aoAbrir?: () => void) {
  const router = useRouter();
  const comLeitura = useModulos().tem("frivoIa");
  const [lendo, setLendo] = useState(false);
  async function ler(f: File | undefined) {
    if (!f || lendo) return;
    const pergunta = confirmarFecharSemSalvar(null);
    if (pergunta && !(await pergunta)) return;
    setLendo(true);
    try {
      const { lerEGuardar } = await import("@/components/financeiro/lancamento/ler-e-guardar");
      const destino = await lerEGuardar(f, comLeitura);
      aoAbrir?.();
      router.push(destino);
    } catch { toast("Sem conexão: a foto não foi enviada. Tente de novo.", "erro"); } finally { setLendo(false); }
  }
  return { disponivel: comLeitura && podePagar, lendo, ler };
}
