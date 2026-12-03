# App do técnico — as automações que faltavam (PR6)

**Sem mudança de schema e sem SQL que altere dados.** Segue o PR5 (`docs/tecnico-os-redesenho-pr5.md`). Fecha as duas
automações pedidas pelo dono que não couberam nos PRs 2 a 5: **voz nos campos de texto** e **relatório ao cliente
automático**.

## O que muda

### 1. Voz nos campos de texto que ainda não tinham

- **Um jeito só de ditar** (`useDitado`, em `components/tecnico/captura.tsx`): o reconhecimento de voz do aparelho, em
  português, somando o que foi falado ao que já estava escrito. O campo de observação com voz que já existia
  (`ObservacaoVoz`: observações do checklist, não atendido, serviço extra, resumo da conclusão) passou a usar o mesmo.
- **"Ditar" novo** (`BotaoDitar`) em:
  - comentário para o escritório (na OS);
  - observação ou motivo da pausa;
  - descrição da despesa;
  - checklist do veículo ("porteiro"): observação do veículo e motivo de não usar.
- O ditado respeita o limite de cada campo. Tocar de novo para de ouvir.
- **Sem sinal** (o reconhecimento do navegador precisa de internet) **ou sem suporte no aparelho**: o botão não aparece
  e o campo segue no teclado. Se o sinal cair no meio, o aviso diz o que fazer.

### 2. Relatório ao cliente automático

- Quando a OS conclui, o cliente recebe por e-mail o **link do relatório**, sem ninguém tocar em "Enviar".
- Vale para a OS que conclui pelo app (a última atividade) e para a concluída pelo escritório (status à mão).
- **É a opção "OS concluída"** de Configurações › E-mail › Notificações, que **nasce desligada**. Com ela desligada,
  nada sai, como hoje.
- O e-mail é o modelo "OS concluída" (editável na mesma tela), com o botão **"Ver o relatório"**. O link abre a página
  pública do aceite:
  - ela mostra o relatório da OS (versão do cliente);
  - se o cliente ainda não confirmou o serviço, a confirmação fica no fim da página.
- **Quem recebe**: os mesmos destinatários dos e-mails de OS (o contato que abriu o chamado, os contatos de Ordens da
  aba Comunicação e as cópias do cadastro). Respeita o "Recebe e-mails de OS" do cliente.
- **A trilha da OS registra** "Relatório enviado ao cliente (automático)" com os destinatários, ou "Relatório automático
  ao cliente não enviado" com o porquê (cliente sem e-mail de OS, e-mail da empresa não configurado, falha do envio).
- Com a confirmação ainda pendente, o envio conta como um pedido de confirmação por e-mail (o escritório vê quando foi
  pedido, como no "Enviar ao cliente").
- **Nunca trava a conclusão**: se o envio falhar, a OS conclui igual.
- **Um jeito só ao concluir a OS** (`lib/os/ao-concluir-server.ts`): relatórios, aceite pendente e o relatório
  automático, nos dois caminhos (automático das atividades e escritório). Antes, cada caminho repetia os dois
  primeiros passos.

## Decisões de produto

- **O relatório automático usa a opção "OS concluída" que já existia, e não uma chave nova.**
  - A opção estava na tela (Configurações › E-mail), desligada por padrão, mas **não enviava nada**: a função que
    mandaria o e-mail nunca era chamada (saiu do código neste PR).
  - Com ela, a automação não precisa de SQL nem de coluna nova.
  - **Atenção antes do merge:** a empresa que já ligou essa opção passa a enviar assim que o PR entrar. Para ver quais
    estão com ela ligada, rode o diagnóstico (só leitura):
    `psql "$DATABASE_URL" -f prisma/sql/diagnostico/relatorio-automatico-quem-tem-ligado.sql`.
    Se alguma não deve enviar, desligue a opção na tela daquela empresa antes do merge.
- **O e-mail automático não pede a confirmação no texto.** No app, o técnico conclui e colhe a assinatura logo depois,
  e as duas operações sobem juntas. Um "confirme o serviço" chegaria a quem acabou de assinar. O texto diz que o
  relatório está no botão e que, se ainda não confirmou, a confirmação fica no fim da página.
- **Reabrir e concluir de novo manda de novo.** A OS reaberta mudou (outra visita, mais um equipamento), e o link
  mostra o relatório como está agora. Concluir uma visita com outra ainda aberta não manda nada.
- **WhatsApp continua no toque** ("Enviar relatório pelo WhatsApp" na OS concluída). Mandar WhatsApp sozinho precisa
  de integração de envio pelo servidor, que o Frivo não tem hoje.
- **Ditado só com sinal.** O reconhecimento de voz do navegador precisa de internet. Sem sinal, o botão some, em vez
  de falhar ao tocar. Nos campos com gravação de áudio (observações), o áudio continua sendo o caminho sem sinal.

## Automações pedidas pelo dono: onde cada uma ficou

| Automação | Onde |
| --- | --- |
| "Usei o previsto" nos materiais | PR2 |
| "Tudo normal" no checklist; medição fora da faixa vira Atenção com foto | PR3 |
| Resumo automático da OS; horários automáticos | PR4 |
| Menos toques no Meu dia | PR5 |
| Voz nos campos de texto (os que faltavam) | **este (PR6)** |
| Relatório ao cliente automático | **este (PR6)** |

## Arquivos

- `components/tecnico/captura.tsx`: `useDitado` e `BotaoDitar`; `ObservacaoVoz` usa o mesmo ditado.
- `components/tecnico/comentarios.tsx`, `pausa.tsx`, `despesas.tsx`, `porteiro.tsx`: o "Ditar".
- `lib/os/aceite-server.ts`: `relatorioAutomaticoAoCliente`.
- `lib/os/ao-concluir-server.ts` (novo): o que acontece quando a OS conclui, um jeito só.
- `lib/os/sincronizar-status.ts` e `app/api/ordens/[id]/route.ts`: usam `aoConcluirOs`.
- `lib/email.ts`: `baseUrl` exportado (o link do e-mail sem pedido do navegador); `enviarOS` (nunca chamada) saiu.
- `lib/email-templates.ts`: o modelo "OS concluída" fala do relatório; o botão é "Ver o relatório".
- `components/config/email-config-client.tsx`: a descrição da opção "OS concluída" diz o que ela faz agora.
- `prisma/sql/diagnostico/relatorio-automatico-quem-tem-ligado.sql` (novo, só leitura).
- Testes:
  - `tests/unit/tecnico-ditado-ui.test.ts` (novo);
  - `tests/unit/relatorio-automatico-pg.test.ts` (novo, PostgreSQL real).

## Prints

Em `docs/prints/tecnico-os-redesenho-pr6/`:
- antes (o PR5, base deste) e depois;
- 390 px (celular) e 768 px (tablet);
- telas (a folha inteira, aberta para caber na imagem):
  - `01-pausar`: a folha de pausa, com o "Ditar" na observação;
  - `02-despesa`: a folha de despesa, com o "Ditar" na descrição;
  - `03-comentarios`: os comentários da OS, com o "Ditar";
  - `04-email-os-concluida` (só depois: antes, o e-mail não saía): o e-mail que o cliente recebe.
