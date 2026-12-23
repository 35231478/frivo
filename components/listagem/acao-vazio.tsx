import Link from "next/link";
import { Plus } from "lucide-react";

/**
 * O primeiro passo de uma lista vazia (docs/varredura/primeiro-dia.md): o mesmo "Novo …" do topo, no meio da tela, onde
 * quem acabou de assinar está olhando. Só para quem pode criar (quem chama confere a permissão) e sem busca nem filtro.
 */
export function AcaoVazio({ rotulo, href, onClick, ...marcas }: { rotulo: string; href?: string; onClick?: () => void } & { [marca: `data-${string}`]: string | boolean | undefined }) {
  const conteudo = <><Plus className="w-4 h-4" aria-hidden /> {rotulo}</>;
  return href
    ? <Link href={href} className="btn-primary mt-1" data-acao-vazio {...marcas}>{conteudo}</Link>
    : <button type="button" onClick={onClick} className="btn-primary mt-1" data-acao-vazio {...marcas}>{conteudo}</button>;
}
