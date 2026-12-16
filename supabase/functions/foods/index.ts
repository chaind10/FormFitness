import { createFoods, baseDeps, createRest } from '../_shared/deno/runtime.ts';
import { handleFoodsRequest } from '../_shared/handlers/foods.ts';

const rest = createRest();
const deps = { ...baseDeps(rest), foods: createFoods(rest) };

Deno.serve((req) => handleFoodsRequest(req, deps));
