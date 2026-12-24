# Cada tipo de serviço no app

Pedido do Edione em 24/12/2026. Até aqui o app tinha sido percorrido quase só com preventiva. Onze serviços de ponta a
ponta, como o técnico, do "Cheguei" ao relatório que o cliente recebe.

## Como foi feito

- Base local de demonstração (empresa Polar), sem produção e sem dado real. Dias 4 e 5 de janeiro de 2027, em 390.
- Dois celulares (Ana e Bruno), com toques de verdade, e o escritório aberto ao lado. Cenário: `tests/robo/dia/servicos.ts`.
- Os tipos de OS nascem como numa empresa nova. Desinstalação, limpeza química e elétrica foram criadas como "Novo tipo".
- Prints: `docs/varredura/prints/app-tecnico/cada-tipo-de-servico/`.

## O achado principal

**Sem modelo próprio, todo serviço abre o checklist da preventiva.** A instalação perguntava da limpeza dos filtros e não
do vácuo. O relatório da instalação começava com "Limpeza dos filtros de ar: OK". Os formulários prontos do sistema já têm
as perguntas certas, mas são longos e ninguém os liga ao serviço.

A correção é a lista pronta por serviço e por equipamento: curta, escolhida pelo escritório ao criar o modelo.

## Os onze serviços

Toques do "Cheguei" à assinatura do cliente. Entre parênteses, sem contar as fotos.

| Serviço | Toques | Perguntava sem precisar | Faltava perguntar | O relatório contava a história? |
|---|---|---|---|---|
| Instalação de split com start-up | 30 (27) | Limpeza de filtros e serpentinas | Vácuo, estanqueidade, tubulação, carga, dreno, disjuntor exclusivo | Não: abria com limpeza, nada da partida |
| Corretiva com compressor fora do veículo | 38 (28) | Checklist inteiro da preventiva; o defeito duas vezes | Defeito, causa, serviço realizado, carga | Não: o defeito consertado saía como recomendação |
| Câmara fria parada, 22h | 21 (14) | Limpeza das serpentinas, às 22h | Temperatura ao chegar e ao sair, superaquecimento | Não: concluiu "Tudo normal" com 12 °C na câmara |
| VRF, 1 condensadora e 24 evaporadoras | 492 (243) em dupla | Pressão, compressor e condensadora em cada quarto | Endereço da unidade, código de erro na central | Em parte: "condensadora limpa" em cada quarto |
| Chiller em dupla | 21 (12) e 4 | Nada grave | Sub-resfriamento, superaquecimento, vazão de água | Sim. A dupla dividiu checklist e medições sem conflito |
| Limpeza química com oficina, dois dias | 10 (7) e 18 (12) | Checklist da preventiva | Produto utilizado; motivo "Retirado para a oficina" | Em parte: não diz que o aparelho saiu e voltou |
| Vistoria para orçamento | 19 (16) | Escolher equipamento para a foto | Acesso, ponto elétrico, etiqueta do aparelho existente | Não: dizia só "Serviço sem equipamento" |
| Desinstalação | 17 (11) | Situação do aparelho que foi embora | Fluido recolhido, destino, ponto isolado | Não: dizia "Funcionando normalmente após o serviço" |
| Garantia (vazamento de água) | 20 (12) | Checklist inteiro da preventiva | O que foi feito antes; o app não diz que é garantia | Em parte |
| Elétrica e duto, sem equipamento | 16 a 20 | Escolher equipamento para a foto | Nada grave | Não: sem o serviço, sem as fotos |
| OS de obra, em dupla | 15 (10) | Nada | Etapa e quantidade executada | Em parte: não dizia o que foi feito |

O número do VRF inclui tentativas repetidas do robô: vale como ordem de grandeza.

## O que foi corrigido, um PR por assunto

| PR | O que muda |
|---|---|
| 35231478/frivo#2126 | Listas prontas: instalação, corretiva, desinstalação, limpeza química e vistoria, para cada equipamento |
| 35231478/frivo#2127 | No VRF e no multi-split, cada unidade responde só os itens dela. A medição da condensadora não trava mais o quarto |
| 35231478/frivo#2128 | O resumo ao cliente conta o serviço: defeito resolvido, serviço sem equipamento, desinstalação |
| 35231478/frivo#2129 | Serviço e problema relatado à vista quando a OS abre direto no equipamento |
| 35231478/frivo#2137 | No dia seguinte, "Pausada: aparelho retirado para limpeza na oficina". OS de ontem não vira "reagendada" |
| 35231478/frivo#2131 | O cartão do Hoje acompanha o que o colega já fez |
| 35231478/frivo#2138 | "Resumo desatualizado" na OS, com um toque para atualizar |

## Medições por equipamento

Faixa só com fonte. Sem fonte segura, o campo entra sem faixa e a empresa preenche.

| Equipamento | Medições | Faixa |
|---|---|---|
| Split, piso-teto, cassete | Vácuo com a bomba ligada | até 500 µmHg (manual do MMA, janela e minisplit) |
| Split, piso-teto, cassete | Vácuo após 5 minutos com a bomba desligada | até 1.500 µmHg (mesmo manual) |
| Ar-condicionado e VRF | Superaquecimento | 5 a 12 K (referência já usada no sistema) |
| Ar-condicionado e VRF | Insuflamento e diferença de temperatura | 10 a 16 °C e 8 a 14 °C (idem) |
| Ar-condicionado e VRF | Pressões | pela tabela do fluido, em "Aplicar faixas sugeridas" |
| Chiller | Água na saída e diferença de temperatura | 5 a 9 °C e 4 a 7 °C (idem) |
| Chiller | Superaquecimento, sub-resfriamento, vazão | sem faixa: a do fabricante |
| Câmara fria | Temperatura ao chegar, ao sair e setpoint | sem faixa: depende do produto guardado |
| Câmara fria e VRF | Vácuo | sem faixa: a do fabricante |
| Todos | Corrente e tensão | sem faixa: a da placa |

As faixas do sistema são referências, não substituem o manual do fabricante. A tabela de fluidos tem R-410A, R-32 e R-22:
faltam R-404A e R-134a, usados em câmara fria e chiller.

## O que já estava certo

- O chiller em dupla: um no checklist, outro nas medições, sem conflito.
- "Medir ambiente" na vistoria: área, carga térmica e tubulação chegam ao escritório.
- Peça que não estava no veículo: lançada pelo nome, e o escritório confere.
- A OS pausada retoma em outro dia com tudo que já tinha sido feito.
- "Outra OS em andamento. Pausar e iniciar?" aparece na hora certa.

## Anotado

- Conferido de novo nos celulares com todas as correções juntas: corretiva (26 toques, 17 sem foto), garantia (27 e 18),
  desinstalação já com o checklist próprio (23 e 14), elétrica (14 e 11) e VRF em dupla.
- "Em andamento há 5 h" conta também o tempo pausado.
- O texto do defeito é pedido de novo ao marcar o equipamento como "Parado".
- "OS de garantia" no app espera a entrada do 35231478/frivo#1438.
- Na obra, a etapa e a quantidade executada continuam no escritório.
- O preço combinado não aparece para o técnico: é a regra atual.

## Perguntas ao Edione, com a recomendação

1. **Aplicar as listas prontas em todos os equipamentos de uma vez?** Hoje é um modelo por equipamento e serviço.
   Recomendação: sim, um botão no escritório, sem mexer no que a empresa já montou.
2. **Fotos gerais no relatório quando a OS não tem equipamento?** Hoje o escritório marca uma por uma.
   Recomendação: sim, entram sozinhas, e o escritório pode tirar.
3. **O resumo ao cliente cita a peça trocada?** Hoje a peça sai só na lista de materiais.
   Recomendação: sim, só o nome, sem preço: "Peça trocada: compressor".
4. **O aparelho desinstalado sai do cadastro ativo e do PMOC?** Hoje continua ativo.
   Recomendação: o escritório confirma com um toque, na OS concluída.
5. **"Retirado para a oficina" como motivo de pausa de fábrica?** Hoje o técnico escreve em "Outro".
   Recomendação: sim, na lista de motivos.
6. **Alerta de câmara fria concluída com temperatura alta?** Depende da faixa de cada câmara.
   Recomendação: guardar a faixa no cadastro da câmara. O app alerta, sem impedir a conclusão.
7. **A OS de ontem que ninguém iniciou volta ao Hoje?** Hoje ela fica só em Agenda › Dias anteriores.
   Recomendação: sim, em uma linha "De ontem, sem iniciar", para o técnico não perder a visita.
