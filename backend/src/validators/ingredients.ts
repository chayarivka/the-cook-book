import { z } from "zod";
import { displayName } from "./displayName.js";

const maxLength = 120;
export const ingredientName = displayName(maxLength);
export const ingredientQuery = z.strictObject({ q: displayName(maxLength, 0).default("") });
