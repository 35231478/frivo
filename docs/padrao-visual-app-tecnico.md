# App do técnico: padrão visual

Decisão do Edione no PR B (#400). O **Meu dia** é o piloto. Aprovado pelo print, o mesmo padrão desce para
**OS, Equipamento, Agenda e Chat**, uma tela por PR.

O objetivo: o app deixa de ter "cara de IA" (saudação, frases explicando, pílulas coloridas, cartões dentro de
cartões, ícones de enfeite) e passa a ter cara de ferramenta de trabalho. Lista densa, rótulo e número, cor só
para estado.

## As 8 regras

1. **Texto: rótulo e número, sem frase com verbo.**
   - Exceções: erro e bloqueio (ex.: "Aguardando pedido do cliente: o escritório precisa informar o pedido
     antes do início"; a trava do checklist do veículo).
   - Sem saudação ("Bom dia, Nome") e sem frase de resumo ("3 OS para hoje, na ordem do horário").
   - Cabeçalho do Meu dia: data curta (`Sex, 4 dez`) e contador (`3 OS, 1 concluída`), com a barra de progresso.
   - "Atualizado às 10:00" e "Atualizar" ficam numa linha discreta.
2. **Objeto repetido é LINHA de lista, não cartão.**
   - Uma linha por item, dentro de uma única caixa com divisórias.
   - Na OS do dia:
     - o horário fica à esquerda;
     - o cliente ocupa até 2 linhas, como no topo da OS (o nome inteiro no `title`);
     - o endereço ocupa outra linha (a unidade abre essa linha, em negrito);
     - depois vêm o serviço e os equipamentos;
     - por último, o estado, com o prazo e a urgência na MESMA linha ("Em andamento", "Vence hoje",
       "Urgente") e o nº da OS à direita. Se não couber, quem desce é o nº da OS, nunca o prazo.
     - Os ícones de ação ficam no canto de cima, ao lado do nome e do endereço; as linhas de baixo usam a
       largura toda.
   - O estado é uma **barra fina à esquerda** (exceção registrada em `docs/design-system.md`).
   - O item atual ou próximo se destaca pelo **peso** do texto, sem moldura grossa.
   - A ação de cada linha é um **ícone de 44 px** na própria linha ("Como chegar", "Câmera"), não um rodapé de
     cartão, no canto de cima.
   - Meta: caber pelo menos 4 OS inteiras em 390x844 sem rolar.
3. **Cor só para estado.**
   - Sem pílulas: o estado é a barra lateral ou um ponto de cor, com o rótulo em texto simples.
   - Contagens viram texto ("1 equip.", "2 materiais").
   - Uma cor de destaque só, a do Frivo (`acento`), reservada para a ação principal da tela ("Cheguei",
     "Ativar").
4. **Menos caixas: cartão só para o que é objeto.**
   - Ações rápidas são uma barra única dividida, não blocos separados (`BARRA_ATALHOS` em
     `components/tecnico/atalho-dia.ts`).
   - Valor com rótulo curto: "R$ 135,00 a receber".
5. **Ícone só onde é botão.** Sai o ícone decorativo (o sol da data, o pin do endereço, o relógio do prazo).
   O nome do botão de ícone vai no `aria-label`.
6. **Pontuação: sem cadeias de "·" e sem travessão em nome e endereço.**
   - Separar por linha ou por peso.
   - O travessão do endereço vira vírgula (`semTravessao`).
7. **Faixa de aviso é uma linha só: rótulo curto e o botão.**
   - Ex.: "Notificações desligadas" com o botão "Ativar".
   - O porquê vai para a tela própria (Perfil › Avisos).
8. **Vocabulário do ofício na frente, onde couber:** tipo de serviço (Preventiva, Corretiva, PMOC), TAG,
   ambiente. Nunca inventar dado: sem tipo cadastrado, usa o título da OS.

**Rótulo de grupo** ("Meu dinheiro", "Hoje") em texto normal com peso (`TITULO_GRUPO`), sem maiúsculas
gritadas.

## Estados da linha (Meu dia)

| Estado | Barra | Rótulo |
|---|---|---|
| A fazer | cinza (`surface-border`) | A fazer |
| Em deslocamento | índigo (`deslocamento`, o mesmo do painel do gestor) | Em deslocamento |
| No local / em andamento / pausada | âmbar (`atencao`) | No local, Em andamento, Pausada |
| Concluída | verde (`success-600`) | Concluída |
| Atrasada | vermelho (`atrasado`) | o estado (A fazer, Em andamento…) e "Atrasada N dias" |
| Cancelada | cinza claro (`surface-linha`) | Cancelada |

"Atrasada" segue a regra única do sistema: o prazo **definido pelo escritório** já passou
(`lib/os/prazo-execucao`, `prazoParaOTecnico`). Nunca é um palpite pelo horário.

## Agenda (PR C)

- A mesma `LinhaOs` do Meu dia; o `CartaoAtividade` antigo saiu do código.
- Cabeçalho: "Agenda" e o período ("14 dias"), sem frase.
- Cada dia é um rótulo de grupo: "Hoje" ou "Amanhã" à frente, a data curta (`Sáb, 5 dez`, `dataCurtaDaChave`)
  e o número de OS à direita ("2 OS").
- Em cada dia, a primeira OS não concluída é a "próxima" (peso maior, "Cheguei" e "A caminho" na linha), como
  no Meu dia.
- Sem OS: "Nenhuma OS nos próximos 14 dias".

## Tela da OS (PR C)

- **Topo**:
  - o cliente em até 2 linhas (o nome inteiro no `title`), sem travessão;
  - o tipo de serviço em negrito e o nº da OS;
  - o estado com o ponto de cor e o rótulo (`PontoEstado`), o prazo em texto colorido e a prioridade em texto
    vermelho, sem pílulas e sem frase;
  - Rota, Ligar, WhatsApp e Detalhes numa barra só, dividida.
- **Detalhes**: rótulos de seção em texto normal com peso; o endereço sem o pin e sem travessão.
- **Abas**: texto com o contador embaixo; a aberta é sublinhada, sem a caixa cinza em volta.
- **Lista de equipamentos**: uma caixa, uma linha por equipamento, com a barra do estado:

  | Estado | Barra | Rótulo |
  |---|---|---|
  | A fazer | cinza (`surface-border`) | A fazer |
  | Com pendência | âmbar (`atencao`) | Falta 1, Faltam N |
  | Completo | verde (`success-600`) | Completo |
  | Não atendido | cinza claro (`surface-linha`) | Não atendido |

  - Na linha: o nome (sem travessão), a TAG em negrito, o ambiente e o tipo; embaixo, o estado, a garantia e a
    comissão em texto ("R$ 15,00 Prevista"), sem pílula, sem ícone de enfeite e sem a seta.
  - "Ler QR Code" e "Da lista" (ou "Cadastrar", sem o módulo de equipamentos) numa barra só, dividida.
- **Extras**: uma linha por serviço extra ("Adicional" e a situação em texto), sem a caixa colorida, sem
  maiúsculas e sem pílula.
- Não muda: a faixa de aviso da OS (só perdeu os ícones de enfeite), o rodapé com a ação principal, o
  comportamento offline e a fila de envio.

## Equipamento (PR D)

- **Topo** sem cartão:
  - o nome em até 2 linhas, sem travessão;
  - embaixo, a TAG em negrito, o ambiente, o tipo e o QR, cada um no seu espaço (sem "·");
  - a garantia e "No aparelho, sem envio" em texto colorido;
  - a barra de progresso (é estado) e a comissão em texto ("Comissão R$ 15,00 Prevista"), sem pílula.
- **Etapas** (Antes, Checklist e medições, Depois): abas sublinhadas, como as da OS. A etapa feita ganha o ponto
  verde (com o nome acessível "feita"), sem o ícone de visto.
- **Seções**: "Fotos antes", "Fotos depois", "Checklist" e "Observação do equipamento" em texto, sem ícone de
  enfeite e sem caixa alta; a contagem de fotos em texto, sem pílula.
- **Checklist**: uma caixa, um item por linha. Com "ver o que falta" aberto, o item que falta ganha o fundo do
  estado "atrasada". A medição fica sem o ícone de régua. Sem checklist: "Sem checklist para este tipo".
- **Fora da faixa**: "Atenção" e a faixa esperada em texto, sem ícone de enfeite e sem "·"; a foto e a
  observação continuam a um toque.
- **Rodapé**:
  - incompleto: "Faltam 3" e, embaixo, "Ver o que falta" (sem travessão);
  - completo: o próximo equipamento e "2 de 3" lado a lado, ou "Último equipamento".
- Não muda:
  - o "Tudo normal";
  - os botões OK, Atenção e N/A (botão pode ter ícone);
  - a lista do que falta (é aviso de bloqueio, a frase fica);
  - a câmera em sequência;
  - o offline e a fila de envio;
  - a comissão ao vivo.

## Despesas (PR D)

- Uma caixa, uma linha por despesa:
  - a categoria e o valor;
  - embaixo, a data, a OS (em negrito), como pagou e a descrição, cada um no seu espaço (sem "·");
  - o estado com o ponto e o rótulo (`PontoEstado`):

  | Situação | Tom | Rótulo |
  |---|---|---|
  | Pendente / no aparelho | andamento (âmbar) | Aguardando aprovação / No aparelho |
  | Aprovada, Reembolsada | concluída (verde) | Aprovada / Reembolsada |
  | Recusada, envio recusado | atrasada (vermelho) | Recusada / Não enviada |

- "Correção no aparelho" é um rótulo ao lado do estado. O motivo da recusa e os erros de envio continuam como
  frase (são erro).
- Corrigir e Excluir numa barra só, dividida (`BARRA_DIVIDIDA`), com toque de 44 px.

## Chat (PR D)

- **Lista de conversas**: as não lidas em número negrito na cor do acento, sem pílula; a linha inteira é o toque,
  sem a seta. A barra inferior continua com o selo.
- **Aviso sem sinal**: a frase fica (é bloqueio); o ícone de enfeite sai.
- Não muda (decisão pendente): os balões, a etiqueta da OS ("OS-4402 · Hospital…") e o seletor de OS são o
  mesmo componente da tela Conversas do escritório (`components/chat/`). Tirar o "·" ali muda a web também.

## Trava do checklist do veículo (PR D)

- **Topo** sem cartão e sem a frase "Antes de começar o dia…":
  - o rótulo "Checklist do veículo";
  - a placa (mono, negrito) e o modelo lado a lado;
  - a data ("Sexta, 04/12").
- **Grupos** (Pneus, Motor…): o nome como rótulo, sem caixa alta e sem a faixa cinza. Isso vale só no app
  (`ItensChecklist grupoApp`); a tela do escritório fica como está.
- Continuam como estão, sem decisão ainda:
  - "Hoje não vou usar o veículo";
  - a correção do checklist de hoje (D13), com as frases dela;
  - a troca do "não vou usar".

## Onde está

- Regras puras: `lib/tecnico/linha-os.ts`
  - `dataCurtaBR`, `dataCurtaDaChave`, `contadorDoDia`, `estadoDaLinha`, `semTravessao`, `textoEquipamentos`
  - testes em `tests/unit/linha-os.test.ts`
- Barra e ponto de estado: `BarraEstado`, `PontoEstado`, `BARRA_TOM`, `TEXTO_TOM` em
  `components/tecnico/estado-linha.tsx` (uma definição só, usada pelo Meu dia, pela Agenda e pela lista de
  equipamentos da OS)
- Linha da OS: `LinhaOs` em `components/tecnico/meu-dia.tsx` (Meu dia e Agenda)
- Topo e ações da OS: `TopoOs` em `components/tecnico/os-moldura.tsx`
- Lista de equipamentos: `components/tecnico/execucao.tsx` (`situacao` dá o rótulo e o tom)
- Ícone de ação: `ACAO_ICONE` em `components/tecnico/rota.tsx`
- Barra de atalhos: `BARRA_ATALHOS` / `ATALHO_DIA` em `components/tecnico/atalho-dia.ts`
- Grade e tipografia: `components/tecnico/grade.tsx`
- Barra de ações dividida: `BARRA_DIVIDIDA` em `components/tecnico/grade.tsx` (topo da OS, "Ler QR / Da lista",
  Corrigir / Excluir da despesa)
- Equipamento: `components/tecnico/equipamento.tsx`; Despesas: `components/tecnico/despesas.tsx`; Chat:
  `components/tecnico/chat.tsx`; Trava: `components/tecnico/porteiro.tsx`

Nova tela no app: segue as regras acima e entra com prints antes/depois em 390 px. Se usar a barra lateral,
registra a exceção em `docs/design-system.md` e no teste de design.
