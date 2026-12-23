import { cn } from "@/lib/utils";

/**
 * Texto longo digitado pela empresa (termo de referência, descrição do orçamento), um parágrafo por bloco. Num bloco só
 * o navegador não reconhece os parágrafos: na impressão deixava uma linha sozinha no pé da folha e o título ("CAPÍTULO 2")
 * separado do que vem embaixo. O texto sai igual ao digitado, com as quebras de linha dele.
 */
export function TextoCorrido({ texto, className }: { texto: string; className?: string }) {
  const paragrafos = texto.replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/).filter((p) => p.trim());
  return (
    <div className={cn("space-y-[1em] [overflow-wrap:anywhere]", className)}>
      {paragrafos.map((p, i) => (
        <p key={i} className={cn("whitespace-pre-wrap [orphans:3] [widows:3]", ehTitulo(p) && "break-after-avoid")}>{p}</p>
      ))}
    </div>
  );
}

/** Linha curta sem pontuação no fim: um título, que fica junto do parágrafo seguinte */
export const ehTitulo = (p: string) => p.trim().length <= 90 && !p.trim().includes("\n") && !/[.;:,!?]$/.test(p.trim());

/** Acima disto a linha da tabela pode ser partida entre folhas (inteira, deixaria quase uma folha em branco antes dela) */
export const LINHA_LONGA = 900;
export const linhaLonga = (...textos: (string | null | undefined)[]) => textos.reduce((s, t) => s + (t?.length ?? 0), 0) > LINHA_LONGA;
export const quebraDaLinha = (...textos: (string | null | undefined)[]) =>
  linhaLonga(...textos) ? "break-inside-auto [&>td]:align-top [orphans:3] [widows:3]" : "break-inside-avoid";
