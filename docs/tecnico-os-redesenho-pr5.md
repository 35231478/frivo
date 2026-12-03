# App do técnico — O que levar e Meu dia (PR5 de 5)

**Sem mudança de banco.** Segue o PR4 (`docs/tecnico-os-redesenho-pr4.md`). O Meu dia fica mais curto e direto: os
atalhos numa linha, o "O que levar" vira uma tela com o "separei", a próxima parada salta aos olhos e o card abre a OS.

## O que muda

1. **Atalhos numa linha só** (`data-atalhos-dia`): **Ler QR · Lançar despesa · Comissões**, três quadrados do mesmo
   tamanho, ao alcance do polegar. Antes eram três blocos empilhados, que empurravam as OS para baixo.
   - **Comissões** mostra a prevista (o que cresce ao longo do dia) e, ao vivo, o selo "+ R$ …" do que está no
     aparelho aguardando envio.
   - **A receber e Paga** saem do Meu dia. Continuam no extrato do Perfil, a um toque do próprio atalho.
   - O leitor de tela lê tudo numa frase: "Minhas comissões: R$ 30,00 prevista, mais R$ 12,50 aguardando envio.
     Atualizado às 12:00".
2. **"O que levar" vira tela** (`?ver=levar`, `VistaOQueLevar`):
   - **No Meu dia**, um card de uma linha: "2 materiais para 2 OS · 0 de 2 separados". Um toque abre a tela.
   - **A tela** mostra a soma do dia e, em cada material, de qual OS ele vem ("OS-12 · OS-15"), para carregar na
     ordem das paradas.
   - **"Separei"**: cada material tem uma caixa de marcar. Marcado, fica riscado; o topo mostra o progresso ("1 de
     2 separados", "Tudo separado"), com **"Desmarcar tudo"**.
   - **Na Agenda**, um card por dia, que abre a tela daquele dia (`?ver=levar&dia=AAAA-MM-DD`).
   - Sem sinal, funciona com o que está no aparelho. Com a opção da empresa desligada, nada aparece.
3. **Próxima parada em destaque**: a primeira OS agendada que falta ganha borda forte e o selo **"Próxima parada"**
   no topo do card. As outras ficam como estão.
4. **O card abre a OS** (a prévia, antes do "Cheguei"; a execução, depois):
   - Antes, o card abria por dentro, mostrando a descrição, o que levar e a dica do "Cheguei".
   - Agora, um toque (corpo ou seta) abre a prévia da OS, que já mostra tudo isso: o que fazer, o que levar, os
     equipamentos e, em **Detalhes**, o pedido do cliente e a orientação do escritório.
   - A prévia é só leitura: a faixa "Toque em “Cheguei” para começar o atendimento." continua lá, e os botões
     Cheguei e A caminho ficam no rodapé.
   - **No próprio card**, os botões continuam: Como chegar, Cheguei e Avisar que estou a caminho.
5. **Detalhes sem texto** diz isso: "Sem descrição nem orientação do escritório." (antes, a folha abria vazia).

## Decisões de produto

- **O card abre a OS (prévia), em vez de abrir por dentro.**
  - É um jeito só: tocar no card sempre leva à OS, antes ou depois do "Cheguei".
  - O que o card mostrava aberto já está na prévia, mais completo (equipamentos, Detalhes).
  - O "Cheguei" continua no card, a um toque, sem precisar abrir a OS.
  - A privacidade da empresa ("exibir dados do cliente" desligado) vale também na prévia: sem nome, telefone nem
    endereço do contato.
- **Comissões no Meu dia mostra só a prevista.**
  - É o número que muda durante o dia (e o "+ aguardando envio").
  - A receber e Paga mudam no fechamento, não no campo: ficam no extrato do Perfil, a um toque.
- **O "separei" fica só no aparelho, por dia.**
  - Não grava nada na OS nem no estoque: é a conferência do técnico ao carregar o carro.
  - **Sem SQL.** Os dias que já passaram saem sozinhos do aparelho.
  - Material que saiu da previsão (a OS mudou) deixa de contar.
  - O que for **usado** continua sendo registrado na OS, como hoje ("Usei o previsto", do PR2, segue
    igual).
- **A tela inicial não muda.** O Meu dia continua sendo a tela inicial (definido pelas anotações 02/12); este PR só
  reorganiza o conteúdo dele.
- **Caso raro sem sinal:** sem internet e com uma OS que o aparelho nunca baixou, o toque no card abre "Esta OS ainda
  não está no aparelho", com o caminho de volta e como resolver (abrir com sinal). Antes, o card abria por dentro com os dados do Meu dia. Na prática,
  o app baixa as OS do dia junto com a lista, então isso só acontece se a lista chegou e as OS não (sinal caiu no
  meio).

## Automações pedidas pelo dono (onde cada uma ficou)

| Automação | Onde |
| --- | --- |
| "Usei o previsto" nos materiais | PR2 |
| "Tudo normal" no checklist | PR3 |
| Medição fora da faixa vira Atenção com foto | PR3 |
| Resumo automático da OS (com voz para corrigir) | PR4 |
| Voz nos campos de texto onde ainda não há | PR6 |
| Horários automáticos | PR4 |
| Relatório ao cliente automático | PR6 (envio pelo servidor, desligado por padrão, chave da empresa) |
| Menos toques no Meu dia (este PR) | atalhos numa linha, card que abre a OS, "separei" |

## Arquivos

- `lib/tecnico/separei.ts` (novo): marcar e desmarcar por dia, o progresso, a limpeza dos dias passados e de qual OS
  vem cada material. Testes em `tests/unit/tecnico-separei.test.ts`.
- `components/tecnico/o-que-levar.tsx`: o card do Meu dia/Agenda vira botão; a nova tela `VistaOQueLevar`.
- `components/tecnico/contexto.tsx` e `app-tecnico.tsx`: a vista `levar` (com o dia opcional) na URL.
- `components/tecnico/atalho-dia.ts` (novo): o estilo comum dos atalhos.
- `components/tecnico/qr-equipamento.tsx`, `despesas.tsx`, `comissoes-do-dia.tsx`: os três como atalhos.
- `components/tecnico/meu-dia.tsx`: a linha de atalhos, o card que abre a OS e o destaque da próxima parada.
- `components/tecnico/os-moldura.tsx`: Detalhes sem texto.
- Testes ajustados:
  - `aviso-cliente-ui`: o card abre a prévia; pedido, orientação e privacidade conferidos na prévia; selo da próxima
    parada.
  - `app-tecnico-ui`: tocar no card leva a `?ver=os&a=…`.
  - `app-campo-leva1-ui`: o atalho "Ler QR".
  - `com2b-app-ui`: o atalho de comissões (prevista, aguardando envio, leitura de tela).
  - `tecnico-o-que-levar-ui`: a tela, o "separei", a Agenda por dia.

## Prints

Em `docs/prints/tecnico-os-redesenho-pr5/`:
- antes (o PR4, base deste) e depois;
- 390 px (celular) e 768 px (tablet);
- telas:
  - `01-meu-dia` (com `-fim`, o fim da lista);
  - `02-o-que-levar` (antes: o card aberto no Meu dia; depois: a tela, com um material separado);
  - `03-toque-no-card` (antes: o card aberto por dentro; depois: a prévia da OS).
