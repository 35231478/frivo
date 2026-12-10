/**
 * Fotos fora do banco (b), PR 1: a foto já vista fica no navegador.
 *  - o anexo ainda no banco sai com cache fixo quando a rota pede (antes: sempre "no-store", e cada visita à
 *    galeria relia a foto inteira do banco);
 *  - sem pedido de cache, continua "no-store" (documentos e as outras rotas não mudam);
 *  - a foto do serviço adicional sai com cache fixo.
 */
import { describe, expect, it, vi } from "vitest";

const foto = vi.hoisted(() => ({ achada: null as any }));
vi.mock("@/lib/prisma", () => ({ prisma: { servicoAdicionalFoto: { findFirst: vi.fn(async () => foto.achada) } } }));
vi.mock("@/lib/permissoes-server", () => ({
  exigirAlgumaPermissao: vi.fn(async () => ({ erro: false, session: { user: { empresaId: "e1", id: "u1", role: "ADMIN" } } })),
}));
vi.mock("@/lib/tecnico/escopo", () => ({ escopoDaSessao: () => ({ restrito: false }), filtroEscopo: () => ({}) }));

import { respostaDoArquivo, CACHE_ARQUIVO_FIXO_SEGUNDOS } from "@/lib/arquivos/servidor";
import { dataUrlDe } from "@/lib/arquivos/chave";

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const FIXO = `private, max-age=${CACHE_ARQUIVO_FIXO_SEGUNDOS}, immutable`;

describe("fotos fora do banco: o navegador guarda a foto já vista", () => {
  it("anexo ainda no banco: com cache pedido, 30 dias; os mesmos bytes e cabeçalhos de segurança", async () => {
    const linha = { nome: "foto.jpg", conteudo: dataUrlDe("image/jpeg", JPG) };
    const com = await respostaDoArquivo("e1", linha, true, { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS });
    const sem = await respostaDoArquivo("e1", linha, true);
    expect(CACHE_ARQUIVO_FIXO_SEGUNDOS).toBe(30 * 24 * 3600);
    expect(com.headers.get("Cache-Control")).toBe(FIXO);
    expect(sem.headers.get("Cache-Control")).toBe("private, no-store");
    expect(new Uint8Array(await com.arrayBuffer())).toEqual(JPG);
    for (const h of ["Content-Type", "Content-Disposition", "X-Content-Type-Options", "Content-Security-Policy"]) expect(com.headers.get(h)).toBe(sem.headers.get(h));
  });

  it("foto do serviço adicional: cache fixo; foto de outra empresa continua 404", async () => {
    const { GET } = await import("@/app/api/servicos-adicionais/fotos/[id]/route");
    foto.achada = { url: dataUrlDe("image/jpeg", JPG) };
    const r = await GET(new Request("http://x/api/servicos-adicionais/fotos/f1") as any, { params: Promise.resolve({ id: "f1" }) });
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe(FIXO);
    foto.achada = null;
    const n = await GET(new Request("http://x/api/servicos-adicionais/fotos/f2") as any, { params: Promise.resolve({ id: "f2" }) });
    expect(n.status).toBe(404);
  });
});
