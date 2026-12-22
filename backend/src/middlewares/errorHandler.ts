import { ListConflict } from "../repositories/shoppingLists.js";
import { InvalidMeasurement } from "../services/shoppingLists.js";
import { QuantityOutOfRange } from "../services/shoppingPreview.js";
import { ImageError } from "../services/imageProcessing.js";
import { RecipeConflict } from "../services/recipes.js";
import { CategoryConflict, MissingDefault } from "../services/categories.js";
import { IncorrectPassword, ProfileConflict } from "../services/users.js";
import { ResourceNotFound } from "../repositories/ownership.js";
import { AuthUnavailable } from "../services/auth.js";
import { EmailConflict } from "../repositories/registration.js";
import type { ErrorRequestHandler } from "express";

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }
  if (error instanceof ImageError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof ListConflict) {
    res.status(409).json({ error: "Shopping list changed" });
    return;
  }
  if (error instanceof InvalidMeasurement) {
    res.status(400).json({ error: "Invalid measurement" });
    return;
  }
  if (error instanceof QuantityOutOfRange) {
    res.status(422).json({ error: "Quantity out of range" });
    return;
  }
  if (error instanceof RecipeConflict) {
    res.status(409).json({ error: "Recipe changed" });
    return;
  }
  if (error instanceof CategoryConflict) {
    res.status(409).json({ error: error.message });
    return;
  }
  if (error instanceof MissingDefault) {
    res.status(503).json({ error: "Default category unavailable" });
    return;
  }
  if (error instanceof IncorrectPassword) {
    res.status(400).json({ error: "Incorrect current password" });
    return;
  }
  if (error instanceof ProfileConflict) {
    res.status(409).json({ error: "Session changed" });
    return;
  }
  if (error instanceof ResourceNotFound) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (error instanceof AuthUnavailable) {
    res.status(503).json({ error: "Authentication unavailable" });
    return;
  }
  if (error instanceof EmailConflict) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }
  if (error instanceof Error && "type" in error && "status" in error &&
      typeof error.status === "number" && [400, 413, 415].includes(error.status)) {
    res.status(error.status).json({ error: "Invalid request body" });
    return;
  }
  res.status(500).json({ error: "Internal server error" });
};
