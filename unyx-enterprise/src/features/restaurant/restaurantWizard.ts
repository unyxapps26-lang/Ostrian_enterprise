// Etapas do cadastro de prato / sabor de pizza (RestaurantItemWizard).

export const WIZARD_STEPS = ["item", "recipe", "sale"] as const
export type WizardStep = (typeof WIZARD_STEPS)[number]
