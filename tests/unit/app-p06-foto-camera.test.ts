/**
 * P-06 (g3-44): "Foto somente pela câmera" vale para as fotos de serviço do equipamento, a ficha, o cadastro e a
 * etiqueta; as fotos gerais da OS, o cupom da despesa e o anexo do chat aceitam a galeria sempre. Uma regra só
 * (`podeGaleria`, lib/tecnico/camera) decide em todos os pontos de foto do app.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CAMERA_SEMPRE, GALERIA_SEMPRE, MSG_GALERIA_SO_GERAL, podeGaleria, type OndeFoto } from "@/lib/tecnico/camera";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

const TODOS: OndeFoto[] = ["equipamento", "ficha", "cadastro", "etiqueta", "pausa", "servicoExtra", "geralOs", "despesa", "chat", "veiculo"];
const ligada = { fotoSomenteCamera: true };
const desligada = { fotoSomenteCamera: false };

describe("podeGaleria: a regra única da galeria no app", () => {
  it("padrão de fábrica: a chave desligada", () => {
    expect(CONFIG_APP_PADRAO.fotoSomenteCamera).toBe(false);
  });

  it("chave DESLIGADA: galeria em tudo, menos nas fotos do veículo (como antes)", () => {
    expect(TODOS.filter((o) => podeGaleria(desligada, o))).toEqual(["equipamento", "ficha", "cadastro", "etiqueta", "pausa", "servicoExtra", "geralOs", "despesa", "chat"]);
    expect(podeGaleria(CONFIG_APP_PADRAO, "equipamento")).toBe(true);
  });

  it("chave LIGADA: só a câmera no equipamento, na ficha, no cadastro e na etiqueta; galeria nas gerais da OS, no cupom e no chat", () => {
    expect(TODOS.filter((o) => !podeGaleria(ligada, o))).toEqual(["equipamento", "ficha", "cadastro", "etiqueta", "pausa", "servicoExtra", "veiculo"]);
    expect(TODOS.filter((o) => podeGaleria(ligada, o))).toEqual(["geralOs", "despesa", "chat"]);
  });

  it("as listas fixas: galeria sempre e câmera sempre, sem sobreposição", () => {
    expect([...GALERIA_SEMPRE]).toEqual(["geralOs", "despesa", "chat"]);
    expect([...CAMERA_SEMPRE]).toEqual(["veiculo"]);
    expect([...GALERIA_SEMPRE].filter((o) => CAMERA_SEMPRE.has(o))).toEqual([]);
  });

  it("o texto da foto da galeria que fica em Geral da OS", () => {
    expect(MSG_GALERIA_SO_GERAL).toBe("Foto da galeria fica em Geral da OS.");
  });
});

describe("todo ponto de foto do app passa pela regra", () => {
  const pasta = join(process.cwd(), "components/tecnico");
  const arquivos = readdirSync(pasta).filter((a) => a.endsWith(".tsx"));
  const fonte = Object.fromEntries(arquivos.map((a) => [a, readFileSync(join(pasta, a), "utf8")]));

  it("ninguém lê a chave direto (nem força a câmera por fora): só `podeGaleria`", () => {
    expect(arquivos.filter((a) => /fotoSomenteCamera/.test(fonte[a]))).toEqual([]);
    expect(arquivos.filter((a) => /<BotaoFoto[^>]*\bsoCamera\b/.test(fonte[a]))).toEqual([]);
  });

  it("cada BotaoFoto e cada CameraSequencia diz onde é a foto", () => {
    const semOnde: string[] = [];
    for (const a of arquivos) {
      for (const m of fonte[a].matchAll(/<(BotaoFoto|CameraSequencia)\b([^>]*?)\/?>/g)) {
        if (!/\bonde=/.test(m[2])) semOnde.push(`${a}: ${m[1]}`);
      }
    }
    expect(semOnde).toEqual([]);
  });

  it("os pontos e o lugar de cada um", () => {
    // P-20: o cupom da despesa abre a câmera do app (BotaoCamera com `onde`)
    const onde = (a: string) => [...fonte[a].matchAll(/<(?:BotaoFoto|CameraSequencia|BotaoCamera)\b[^>]*?\bonde="(\w+)"/g)].map((m) => m[1]);
    expect(onde("cadastro-equipamento.tsx")).toEqual(["etiqueta", "cadastro", "etiqueta"]);
    expect(onde("ficha-equipamento.tsx")).toEqual(["ficha"]);
    expect(onde("unidade-externa.tsx")).toEqual(["etiqueta", "cadastro"]);
    expect(onde("equipamento.tsx")).toEqual(["equipamento", "equipamento"]);
    expect(onde("camera-rapida.tsx")).toEqual(["equipamento"]);
    expect(onde("despesas.tsx")).toEqual(["despesa", "despesa"]);
    expect(onde("pausa.tsx")).toEqual(["pausa"]);
    expect(onde("execucao.tsx")).toEqual(["servicoExtra"]);
    expect(onde("fotos-os.tsx")).toEqual(["geralOs"]);
    expect(onde("fotos-chat.tsx")).toEqual(["chat"]);
    expect(onde("fotos-veiculo-app.tsx")).toEqual(["veiculo"]);
    // As câmeras do equipamento (BotaoCamera) são do equipamento; a aba Fotos e o leitor de etiqueta perguntam à regra
    expect(fonte["camera-sequencia.tsx"]).toMatch(/onde = "equipamento"/);
    expect(fonte["fotos-os.tsx"]).toMatch(/podeGaleria\(config, "geralOs"\)/);
    expect(fonte["leitor-etiqueta.tsx"]).toMatch(/podeGaleria\(config, "etiqueta"\)/);
  });
});
