/**
 * A cautious, name-based allergen hint. Food databases rarely give reliable allergen data, so the
 * app never says a food is safe: it only points out words linked to the person's allergies and
 * always asks them to check the label.
 */
import type { Allergen } from '@/features/profile/types';

const PATTERNS: Record<Allergen, RegExp> = {
  peanuts: /\b(peanut|groundnut)/i,
  tree_nuts: /\b(almond|cashew|walnut|pecan|hazelnut|pistachio|macadamia|brazil nut|pine nut|praline|marzipan|nutella)/i,
  milk: /\b(milk|cheese|butter|cream|yogh?urt|whey|casein|lactose|ghee|kefir|paneer|ricotta|mozzarella|parmesan)/i,
  eggs: /\b(eggs?|omelett?e|mayonnaise|mayo|meringue|frittata)\b/i,
  fish: /\b(fish|salmon|tuna|cod|trout|sardine|anchov|mackerel|halibut|tilapia|haddock|pollock|herring)/i,
  shellfish: /\b(shrimp|prawn|crab|lobster|clam|mussel|oyster|scallop|squid|calamari|octopus|crayfish)/i,
  soy: /\b(soy|soya|tofu|edamame|tempeh|miso)/i,
  wheat: /\b(wheat|bread|pasta|spaghetti|noodle|flour|couscous|semolina|bulgur|seitan|cracker|biscuit|bagel|croissant|tortilla|pizza|cereal)/i,
  sesame: /\b(sesame|tahini|hummus|halva)/i,
};

export function allergenHints(food: { name: string; brand?: string | null }, allergies: readonly Allergen[]): Allergen[] {
  if (allergies.length === 0) return [];
  const text = `${food.name} ${food.brand ?? ''}`;
  return allergies.filter((a) => PATTERNS[a].test(text));
}
