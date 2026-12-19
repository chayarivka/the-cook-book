import { z } from "zod";
import { displayName } from "./displayName.js";

export { resourceId as categoryId } from "./resourceId.js";

export const categoryInput = z.strictObject({
  name: displayName(80),
});
