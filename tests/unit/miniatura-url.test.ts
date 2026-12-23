/** As grades pequenas pedem a miniatura (~320 px) da foto de atendimento; o link de ampliar continua com a foto inteira */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { miniaturaDaFoto } from "@/lib/arquivos/miniatura-url";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("miniatura das fotos nas grades", () => {
  it("foto de atendimento: ?tam=mini; as outras rotas, como estão", () => {
    expect(miniaturaDaFoto("/api/fotos-atendimento/abc123")).toBe("/api/fotos-atendimento/abc123?tam=mini");
    expect(miniaturaDaFoto("/api/fotos-atendimento/abc123?tam=mini")).toBe("/api/fotos-atendimento/abc123?tam=mini");
    expect(miniaturaDaFoto("/api/conversas/fotos/x1")).toBe("/api/conversas/fotos/x1");
    expect(miniaturaDaFoto("/api/servicos-adicionais/fotos/x2")).toBe("/api/servicos-adicionais/fotos/x2");
    expect(miniaturaDaFoto("data:image/jpeg;base64,AAAA")).toBe("data:image/jpeg;base64,AAAA");
  });

  it("execução da OS e histórico do equipamento: a imagem pequena é a miniatura, o link abre a inteira", () => {
    const execucao = ler("components/os/execucao-equipamento.tsx");
    expect(execucao).toContain('<a href={`/api/fotos-atendimento/${f.id}`} target="_blank"');
    expect(execucao).toContain('<img src={`/api/fotos-atendimento/${f.id}?tam=mini`}');
    const perfil = ler("components/equipamentos/equipamento-perfil.tsx");
    expect(perfil).toMatch(/<a key=\{url\} href=\{url\}[^>]*>\s*\{\/\*[^*]*\*\/\}\s*<img src=\{miniaturaDaFoto\(url\)\} alt="Foto do atendimento"/);
  });
});
