import { describe, expect, it } from "vitest"

import {
  choiceError,
  chosenOptions,
  displayName,
  fromGroupDrafts,
  optionsExtra,
  toGroupDrafts,
  toggleChoice,
  type ProductOptionGroup,
} from "./menuOptions"

const groups: ProductOptionGroup[] = [
  {
    id: "g1",
    name: "Ponto",
    min: 1,
    max: 1,
    options: [
      { id: "o1", name: "Mal passado", price: 0 },
      { id: "o2", name: "Ao ponto", price: 0 },
    ],
  },
  {
    id: "g2",
    name: "Adicionais",
    min: 0,
    max: 2,
    options: [
      { id: "o3", name: "Bacon", price: 4 },
      { id: "o4", name: "Ovo", price: 2.5 },
      { id: "o5", name: "Queijo", price: 3 },
    ],
  },
]

describe("escolha do garçom", () => {
  it("exige o grupo obrigatório e respeita o máximo", () => {
    expect(choiceError(groups, [])).toBe('Escolha uma opção em "Ponto".')
    expect(choiceError(groups, ["o1"])).toBeNull()
    expect(choiceError(groups, ["o1", "o3", "o4", "o5"])).toBe('No máximo 2 em "Adicionais".')
  })

  it("escolha única troca a anterior; múltipla para no máximo", () => {
    let chosen = toggleChoice(groups, [], "o1")
    chosen = toggleChoice(groups, chosen, "o2")
    expect(chosen).toEqual(["o2"])
    chosen = toggleChoice(groups, chosen, "o3")
    chosen = toggleChoice(groups, chosen, "o4")
    chosen = toggleChoice(groups, chosen, "o5")
    expect(chosen).toEqual(["o2", "o3", "o4"])
    expect(toggleChoice(groups, chosen, "o3")).toEqual(["o2", "o4"])
  })

  it("monta nome e preço na ordem do cadastro", () => {
    const options = chosenOptions(groups, ["o4", "o2", "o3"])
    expect(options.map((o) => o.name)).toEqual(["Ao ponto", "Bacon", "Ovo"])
    expect(optionsExtra(options)).toBe(6.5)
    expect(displayName("Burger", options)).toBe("Burger (Ao ponto, Bacon, Ovo)")
    expect(displayName("Burger", [])).toBe("Burger")
  })
})

describe("cadastro dos grupos", () => {
  it("ida e volta pelo formulário mantém os grupos", () => {
    const result = fromGroupDrafts(toGroupDrafts(groups))
    expect(result).toEqual({ groups })
  })

  it("aceita preço com vírgula ou ponto, ignora linhas vazias e limita o máximo", () => {
    const result = fromGroupDrafts([
      {
        id: "g",
        name: " Tamanho ",
        required: true,
        max: "5",
        options: [
          { id: "a", name: "Médio", price: "" },
          { id: "b", name: "Grande", price: "4,50" },
          { id: "c", name: "Família", price: "9.9" },
          { id: "d", name: "  ", price: "" },
        ],
      },
      { id: "vazio", name: "", required: false, max: "1", options: [{ id: "e", name: "", price: "" }] },
    ])
    expect(result).toEqual({
      groups: [
        {
          id: "g",
          name: "Tamanho",
          min: 1,
          max: 3,
          options: [
            { id: "a", name: "Médio", price: 0 },
            { id: "b", name: "Grande", price: 4.5 },
            { id: "c", name: "Família", price: 9.9 },
          ],
        },
      ],
    })
  })

  it("avisa grupo sem nome, sem opção e preço inválido", () => {
    const base = { id: "g", required: false, max: "1" }
    expect(fromGroupDrafts([{ ...base, name: "", options: [{ id: "a", name: "X", price: "" }] }])).toHaveProperty("error")
    expect(fromGroupDrafts([{ ...base, name: "Molho", options: [{ id: "a", name: "", price: "" }] }])).toEqual({
      error: 'Cadastre ao menos uma opção em "Molho".',
    })
    expect(fromGroupDrafts([{ ...base, name: "Molho", options: [{ id: "a", name: "Barbecue", price: "abc" }] }])).toEqual({
      error: 'Preço inválido em "Barbecue".',
    })
  })

  it("keeps the ingredient an extra uses and how much", () => {
    const group = { id: "g", name: "Adicionais", required: false, max: "2", options: [
      { id: "b", name: "Bacon", price: "4", ingredientId: "p-bacon", amount: "0,03" },
      { id: "o", name: "Ovo", price: "2", ingredientId: "", amount: "" },
    ] }
    const result = fromGroupDrafts([group])
    expect(result).toEqual({ groups: [{ id: "g", name: "Adicionais", min: 0, max: 2, options: [
      { id: "b", name: "Bacon", price: 4, ingredient_id: "p-bacon", amount: 0.03 },
      { id: "o", name: "Ovo", price: 2 },
    ] }] })
    expect(toGroupDrafts("groups" in result ? result.groups : [])[0].options[0]).toMatchObject({ ingredientId: "p-bacon", amount: "0,03" })
    expect(fromGroupDrafts([{ ...group, options: [{ id: "b", name: "Bacon", price: "4", ingredientId: "p-bacon", amount: "" }] }])).toEqual({
      error: 'Informe quanto "Bacon" gasta do insumo.',
    })
  })
})
