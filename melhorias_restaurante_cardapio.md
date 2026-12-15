# Melhorias — tela de produtos do restaurante (Cardápio)

Levantada em 2026-12-12 a partir da tela "Catálogo PDV" no segmento restaurante. Feito em 2026-12-15 (tela Cardápio, supabase/restaurant_menu_and_bills.sql). Item 5: ordem por setas (subir/descer), não por arrastar.

## Cabeçalho
1. [x] Trocar "Catálogo PDV" por **"Cardápio"** e reescrever o subtítulo na linguagem do restaurante.
2. [x] Esconder **Importar XML** e **Variações** no restaurante. Importar XML pode ficar em "Insumos" (nota do fornecedor).

## Organização da lista
3. [x] **Agrupar por seção do cardápio** (Lanches, Pratos, Bebidas, Porções), com cabeçalho por grupo.
4. [x] Abas **Cardápio** e **Insumos**: ingredientes separados dos pratos.
5. [x] Arrastar para ordenar itens e seções (é a ordem em que aparecem na comanda).

## Colunas
6. [x] Tirar a coluna **"Segmento"** (repete a seção e mostra "Varejo" / "Alimento / preparo").
7. [x] Selo de tipo vira ícone curto: prato, bebida ou insumo.
8. [x] **Margem** ao lado do preço (preço − custo, em %), com o custo vindo da ficha técnica; aviso em vermelho quando o prato não tiver ficha técnica.
9. [x] Coluna **"Preparo"** (cozinha/bar/direto + tempo) no lugar de "Regras".
10. [x] Mostrar quantas opções o item tem (ex.: "3 opções").
11. [x] Estoque: para prato, "pela ficha técnica" em vez de "Não controla"; estoque negativo em vermelho com aviso.
12. [x] Avisar quando a unidade não combina com o tipo (ex.: BATATA FRIRA aparece como "49 g").

## Ações rápidas
13. [x] Botão **"Esgotado hoje"**: tira da comanda até o dia seguinte sem desativar o produto.
14. [x] **Editar preço direto na linha**.
15. [x] Botão **"Ficha técnica"** na linha (abrir ou criar a receita).
16. [x] Trocar os 4 ícones soltos por "Editar" + menu "⋯" (excluir fica escondido).

## Filtros e indicadores
17. [x] Filtros do restaurante: seção, tipo, "sem ficha técnica", "esgotados", "estoque baixo ou negativo".
18. [x] Indicadores do topo: itens no cardápio, sem ficha técnica, esgotados hoje, insumos abaixo do mínimo.

## Visual
19. [x] Foto do prato (opcional), base para um futuro cardápio digital.
20. [x] Linhas mais compactas, com menos selos por linha.
