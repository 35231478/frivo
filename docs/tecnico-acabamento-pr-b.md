# App do técnico — acabamento (PR B, teste de 04/12)

Os itens 7 (alinhamento em 390 px) e 8 (Perfil novo) do teste do Edione em produção.

**Sem mudança de banco.** Não tem SQL. Nenhum dado existente muda.

## 7. Alinhamento em 390 px: uma grade só

As medidas ficam num arquivo só, `components/tecnico/grade.tsx`. As telas usam essas medidas em vez de copiar classes:

| Item | Regra |
|---|---|
| Margem lateral | A do `<main>` da casca, 16 px. Nada encosta na borda; o chat passou de 12 para 16 px. |
| Card | `CARTAO`: fundo branco, borda e raio de card. Entre cards, 12 px (`PILHA`). |
| Texto | `TITULO_TELA` (título da tela, 24 px), `TITULO_CARTAO`, `APOIO` (linha de apoio) e `LEGENDA`. Os grupos ("MEU DINHEIRO", o dia da Agenda) usam `TITULO_GRUPO`. |
| Linhas longas | Nome do cliente, endereço e equipamento ficam em no máximo 2 linhas, com reticências. O texto completo fica no `title`. |
| Linha de lista | `LinhaApp`: ícone à esquerda, rótulo, valor curto à direita e seta. Altura de 56 px. |
| Toque | Mínimo de 44 px (`touch-target`) em tudo o que se toca. |
| Voltar | `BotaoVoltar` / `TopoSubtela`: sempre no alto, à esquerda, com o nome da tela de origem ("← Perfil", "← Meu dia"), e o título logo abaixo. |
| Ação principal | Fica onde já estava, a mesma em todas as telas: a barra fixa da OS e "Lançar despesa" no topo da lista. |

## 8. Perfil novo

- **Faixa do alto:** foto (ou iniciais), nome, função · empresa e o estado do aparelho ("Sincronizado · 10:00", "2 a enviar"…). Tocar na faixa abre **Sincronização**: o que está no aparelho, "Sincronizar agora" e as gravações recusadas com o porquê.
- **Meu dinheiro:**
  - **Comissões**, com o valor **a receber** à direita (prevista + liberada, o mesmo número do card do Meu dia).
  - **Despesas**, com o total **pendente** à direita.
  - **Dados de pagamento.**
- **Meu trabalho:** só **Contagem de estoque**, para quem conta estoque. Para os outros técnicos o grupo fica vazio e sai inteiro: o Perfil fica com Meu dinheiro, Conta e Sair.
- **Conta:**
  - **Meus dados**: dados pessoais, foto, segurança e a tela inicial do app.
  - **Avisos**: sempre com a sua linha, mostrando o estado neste aparelho (Ligados, Desligados, Bloqueados…). A tela tem ativar, enviar teste e "Escolher os avisos". Sem push no servidor, a linha diz "Indisponíveis" e a tela explica.
  - **App de rota**, com o app escolhido.
- **Sair** fica separado, no fim.
- Cada linha abre a sua tela (`?ver=perfil&sec=…`), com "← Perfil" no alto. Não há sanfona na lista.
- O que a empresa não usa some:
  - sem o módulo **Estoque** ou sem a permissão de contar → sem "Contagem";
  - sem **Desempenho** (comissão) → sem "Comissões";
  - empresa que não lança despesas → sem "Despesas" e sem "Dados de pagamento".
  - Um grupo sem linhas não aparece.

### O checklist do veículo não está no Perfil (ajuste do Edione depois do print)

O checklist do veículo é **só a trava do Meu dia**:
- aparece apenas no dia em que o técnico tem de responder, conforme a configuração de cada técnico;
- quando aparece, é obrigatório: as OS do dia (Meu dia e Agenda de hoje) só aparecem depois de responder, também sem sinal;
- respondido, some.

Não há entrada permanente de checklist em lugar nenhum do app. Com isso saíram do Perfil:
- a linha "Checklist do veículo", com o link para `/veiculos/checklist`;
- o "Corrigir o checklist de hoje" (D13), que só tinha entrada ali.

A trava não mudou, e os testes cobrem:
- dia devido e não respondido → as OS de hoje não aparecem no Meu dia nem na Agenda, nem pelo endereço da Agenda, também sem sinal (com a lista guardada no aparelho);
- respondido → aparecem;
- sem checklist configurado, ou já respondido aqui ou em outro aparelho → Meu dia normal, sem nada de checklist na tela nem no Perfil.

Ficou como já era no master: depois de "Hoje não vou usar o veículo", o Meu dia mostra "Hoje: sem o veículo · Fazer checklist do veículo", que some quando o checklist é feito.

Se o servidor recusar o checklist enviado, o motivo aparece em **Perfil › Sincronização**, junto com as outras gravações que não subiram. Antes ficava no Perfil.

## Decisões de produto

1. **O valor de Comissões é o "a receber" (prevista + liberada)**, igual ao card do Meu dia. A paga fica no extrato.
   - A consulta é a mesma do card: guardada no aparelho e repetida no máximo a cada 5 minutos.
   - Antes, o Perfil só perguntava "a empresa usa comissão?" (`?so=ativo`); agora traz os totais.
2. **O valor de Despesas é o total das PENDENTES.** Despesa com erro de envio não conta, porque ainda não chegou ao escritório. Sem pendente, a linha fica sem valor; nunca mostra "R$ 0,00".
   - Num aparelho novo, o Perfil baixa a lista uma vez, para o valor não depender de abrir "Minhas despesas" antes.
3. **O checklist do veículo saiu do Perfil** (palavra do Edione): é só a trava do Meu dia, sem entrada permanente. O "Corrigir o checklist de hoje" (D13) ficou sem entrada no app.
   - O formulário de correção e o servidor continuam aceitando a correção; nada foi apagado.
   - Se for para apagar de vez, ou para dar outra entrada à correção, isso fica para um PR separado.
4. **O e-mail saiu da faixa do alto.** O pedido foi "foto, nome, função e estado do aparelho". O e-mail de login continua em Meus dados, só leitura.
5. **"Sincronização" não é uma linha da lista:** abre pela faixa (o estado do aparelho) e pelo indicador do topo, que antes abria o Perfil inteiro.
6. **"Tela inicial" ficou dentro de Meus dados** (é da conta, grava no servidor). O pedido não a listava como linha própria.
7. **O erro de envio do checklist** (antes no Perfil) aparece em Perfil › Sincronização, com as outras gravações recusadas.
8. **Avisos tem sempre a sua linha em Conta.** Sem push no servidor, a linha mostra "Indisponíveis" e a tela explica.
9. **Contagem de estoque continua em "Meu trabalho"**, só para quem conta estoque, para não perder a entrada que já existia. Para quem não conta, o grupo não aparece.

## Pontas soltas do mesmo tipo, corrigidas no caminho

- **Agenda:** o nome do dia saía "Sexta-Feira, 4 De Dez" (o `capitalize` punha maiúscula em tudo); agora sai como o sistema escreve, no estilo de título de grupo.
- **OS:** o nome do cliente no topo chegava a 3 linhas; agora são 2, com reticências. O mesmo vale para o título do equipamento.
- **Voltar com tamanhos diferentes** (equipamento, execução, O que levar, QR, despesas): agora é um botão só, de 44 px.
- **Chat:** margens de 12 px; agora 16 px como o resto do app.
- **Desempenho:** raio `rounded-xl` diferente dos outros cards; agora `rounded-card`. O título ficou do tamanho dos outros.
- **Atalho "Fazer checklist do veículo" no Meu dia** (o de depois do "não vou usar"): ficava abaixo de 44 px.
- **Avisos ("Enviar teste" e "Desativar"):** botões abaixo de 44 px no app.
- **Indicador do topo:** "Toque para ver o motivo" abria o Perfil inteiro; agora abre Sincronização, onde está o motivo.
- **Aviso do app de rota:** dizia "Troque em Perfil › Meus dados"; agora diz "Perfil › App de rota".
- **Resiliência:** se a lista de despesas não baixar (sem sinal, aparelho sem banco), o Perfil continua de pé com a cópia guardada.

Visto e **não mexido** (já era assim antes): o botão da câmera, flutuante, pode cobrir o último "Da lista" da OS quando a lista é longa.

## Arquivos

- Novo: `components/tecnico/grade.tsx`.
- Perfil:
  - `components/tecnico/perfil.tsx` (reescrito);
  - `contexto.tsx` (`SECOES_PERFIL`; `estoque` no usuário);
  - `app/tecnico/page.tsx` (Loja de Módulos: Estoque);
  - `comissoes-do-dia.tsx` (`useTotaisComissao`);
  - `lib/tecnico/comissao.ts` (`aReceber`, a mesma função do PR A);
  - `despesas.tsx` (`totalPendente`, `useDespesasConhecidas`);
  - `dados-pagamento-app.tsx`, `rota.tsx`, `porteiro.tsx`, `app-tecnico.tsx`.
- Grade: `meu-dia.tsx`, `os-moldura.tsx`, `equipamento.tsx`, `execucao.tsx`, `o-que-levar.tsx`, `qr-equipamento.tsx`, `chat.tsx`, `desempenho.tsx`, `components/push/notificacoes-aparelho.tsx`.
- Testes:
  - novo: `tests/unit/tecnico-acabamento-pr-b.test.ts`;
  - ajustados ao Perfil novo, sem afrouxar: `tecnico-avatar-perfil`, `comissoes-app`, `reembolso-colaborador-ui`, `tecnico-trocar-senha`, `tecnico-email-login`, `checklist-diario-app`, `chat-1-app-ui`, `tecnico-offline-endurecido`, `janeiro-app-ui`.
- Prints antes/depois, 390 px (celular) e 768 px (tablet): `docs/prints/tecnico-acabamento-pr-b/`.
